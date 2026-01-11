package main

import (
	"bufio"
	"context"
	"embed"
	"encoding/json"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/fsnotify/fsnotify"
)

//go:embed dist/web
var webFiles embed.FS

// ======================== 数据结构定义 ========================

// HistoryEntry 对应 TypeScript 的 HistoryEntry 接口
type HistoryEntry struct {
	Display   string `json:"display"`
	Timestamp int64  `json:"timestamp"`
	Project   string `json:"project"`
	SessionID string `json:"sessionId,omitempty"`
}

// Session 对应 TypeScript 的 Session 接口
type Session struct {
	ID          string `json:"id"`
	Display     string `json:"display"`
	Timestamp   int64  `json:"timestamp"`
	Project     string `json:"project"`
	ProjectName string `json:"projectName"`
}

// ConversationMessage 对应 TypeScript 的 ConversationMessage 接口
type ConversationMessage struct {
	Type       string                 `json:"type"`
	UUID       string                 `json:"uuid,omitempty"`
	ParentUUID string                 `json:"parentUuid,omitempty"`
	Timestamp  string                 `json:"timestamp,omitempty"`
	SessionID  string                 `json:"sessionId,omitempty"`
	Message    map[string]interface{} `json:"message,omitempty"`
	Summary    string                 `json:"summary,omitempty"`
}

// StreamResult 对应 TypeScript 的 StreamResult 接口
type StreamResult struct {
	Messages   []ConversationMessage `json:"messages"`
	NextOffset int64                 `json:"nextOffset"`
}

// ======================== 存储层实现 ========================

// Storage 管理会话数据的存储和访问
type Storage struct {
	claudeDir    string
	projectsDir  string
	fileIndex    sync.Map // map[string]string, sessionID -> filePath
	historyCache []HistoryEntry
	cacheMutex   sync.RWMutex
	dedupeMap    sync.Map // map[string]*sync.Mutex, 去重锁
}

// NewStorage 创建新的存储实例
func NewStorage(claudeDir string) *Storage {
	if claudeDir == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			log.Fatal("无法获取用户主目录:", err)
		}
		claudeDir = filepath.Join(home, ".claude")
	}

	return &Storage{
		claudeDir:   claudeDir,
		projectsDir: filepath.Join(claudeDir, "projects"),
	}
}

// LoadStorage 初始化存储，构建文件索引并加载历史缓存
func (s *Storage) LoadStorage() error {
	var wg sync.WaitGroup
	errChan := make(chan error, 2)

	wg.Add(2)
	go func() {
		defer wg.Done()
		if err := s.buildFileIndex(); err != nil {
			errChan <- err
		}
	}()

	go func() {
		defer wg.Done()
		if err := s.loadHistoryCache(); err != nil {
			errChan <- err
		}
	}()

	wg.Wait()
	close(errChan)

	for err := range errChan {
		if err != nil {
			return err
		}
	}

	return nil
}

// buildFileIndex 构建 sessionID 到文件路径的索引
func (s *Storage) buildFileIndex() error {
	entries, err := os.ReadDir(s.projectsDir)
	if err != nil {
		// 项目目录可能还不存在
		return nil
	}

	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}

		projectPath := filepath.Join(s.projectsDir, entry.Name())
		files, err := os.ReadDir(projectPath)
		if err != nil {
			continue
		}

		for _, file := range files {
			if strings.HasSuffix(file.Name(), ".jsonl") {
				sessionID := strings.TrimSuffix(file.Name(), ".jsonl")
				filePath := filepath.Join(projectPath, file.Name())
				s.fileIndex.Store(sessionID, filePath)
			}
		}
	}

	return nil
}

// loadHistoryCache 加载历史记录缓存
func (s *Storage) loadHistoryCache() error {
	historyPath := filepath.Join(s.claudeDir, "history.jsonl")
	data, err := os.ReadFile(historyPath)
	if err != nil {
		// 历史文件可能还不存在
		s.cacheMutex.Lock()
		s.historyCache = []HistoryEntry{}
		s.cacheMutex.Unlock()
		return nil
	}

	lines := strings.Split(strings.TrimSpace(string(data)), "\n")
	entries := make([]HistoryEntry, 0, len(lines))

	for _, line := range lines {
		if line == "" {
			continue
		}
		var entry HistoryEntry
		if err := json.Unmarshal([]byte(line), &entry); err != nil {
			// 跳过格式错误的行
			continue
		}
		entries = append(entries, entry)
	}

	s.cacheMutex.Lock()
	s.historyCache = entries
	s.cacheMutex.Unlock()

	return nil
}

// InvalidateHistoryCache 使历史缓存失效
func (s *Storage) InvalidateHistoryCache() {
	s.cacheMutex.Lock()
	s.historyCache = nil
	s.cacheMutex.Unlock()
}

// AddToFileIndex 添加会话文件到索引
func (s *Storage) AddToFileIndex(sessionID, filePath string) {
	s.fileIndex.Store(sessionID, filePath)
}

// encodeProjectPath 编码项目路径
func encodeProjectPath(path string) string {
	replacer := strings.NewReplacer("/", "-", ".", "-")
	return replacer.Replace(path)
}

// getProjectName 从项目路径提取项目名
func getProjectName(projectPath string) string {
	parts := strings.Split(strings.Trim(projectPath, "/"), "/")
	if len(parts) > 0 {
		return parts[len(parts)-1]
	}
	return projectPath
}

// findSessionByTimestamp 根据时间戳查找会话
func (s *Storage) findSessionByTimestamp(encodedProject string, timestamp int64) (string, error) {
	projectPath := filepath.Join(s.projectsDir, encodedProject)
	files, err := os.ReadDir(projectPath)
	if err != nil {
		return "", err
	}

	var closestFile string
	var closestTimeDiff int64 = 1<<63 - 1 // MaxInt64

	for _, file := range files {
		if !strings.HasSuffix(file.Name(), ".jsonl") {
			continue
		}

		filePath := filepath.Join(projectPath, file.Name())
		info, err := os.Stat(filePath)
		if err != nil {
			continue
		}

		mtime := info.ModTime().UnixMilli()
		timeDiff := abs64(mtime - timestamp)
		if timeDiff < closestTimeDiff {
			closestTimeDiff = timeDiff
			closestFile = file.Name()
		}
	}

	if closestFile != "" {
		return strings.TrimSuffix(closestFile, ".jsonl"), nil
	}

	return "", fmt.Errorf("未找到会话文件")
}

// findSessionFile 查找会话文件路径
func (s *Storage) findSessionFile(sessionID string) (string, error) {
	if filePath, ok := s.fileIndex.Load(sessionID); ok {
		return filePath.(string), nil
	}

	targetFile := sessionID + ".jsonl"
	entries, err := os.ReadDir(s.projectsDir)
	if err != nil {
		return "", err
	}

	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}

		projectPath := filepath.Join(s.projectsDir, entry.Name())
		files, err := os.ReadDir(projectPath)
		if err != nil {
			continue
		}

		for _, file := range files {
			if file.Name() == targetFile {
				filePath := filepath.Join(projectPath, targetFile)
				s.fileIndex.Store(sessionID, filePath)
				return filePath, nil
			}
		}
	}

	return "", fmt.Errorf("未找到会话文件: %s", sessionID)
}

// GetSessions 获取所有会话列表
func (s *Storage) GetSessions() ([]Session, error) {
	// 去重逻辑
	key := "getSessions"
	mu := s.getDedupeLock(key)
	mu.Lock()
	defer mu.Unlock()

	s.cacheMutex.RLock()
	entries := s.historyCache
	s.cacheMutex.RUnlock()

	if entries == nil {
		if err := s.loadHistoryCache(); err != nil {
			return nil, err
		}
		s.cacheMutex.RLock()
		entries = s.historyCache
		s.cacheMutex.RUnlock()
	}

	sessions := make([]Session, 0, len(entries))
	seenIDs := make(map[string]bool)

	for _, entry := range entries {
		sessionID := entry.SessionID
		if sessionID == "" {
			encodedProject := encodeProjectPath(entry.Project)
			found, err := s.findSessionByTimestamp(encodedProject, entry.Timestamp)
			if err != nil {
				continue
			}
			sessionID = found
		}

		if sessionID == "" || seenIDs[sessionID] {
			continue
		}

		seenIDs[sessionID] = true
		sessions = append(sessions, Session{
			ID:          sessionID,
			Display:     entry.Display,
			Timestamp:   entry.Timestamp,
			Project:     entry.Project,
			ProjectName: getProjectName(entry.Project),
		})
	}

	// 按时间戳降序排序
	sort.Slice(sessions, func(i, j int) bool {
		return sessions[i].Timestamp > sessions[j].Timestamp
	})

	return sessions, nil
}

// GetProjects 获取所有项目列表
func (s *Storage) GetProjects() ([]string, error) {
	s.cacheMutex.RLock()
	entries := s.historyCache
	s.cacheMutex.RUnlock()

	if entries == nil {
		if err := s.loadHistoryCache(); err != nil {
			return nil, err
		}
		s.cacheMutex.RLock()
		entries = s.historyCache
		s.cacheMutex.RUnlock()
	}

	projectSet := make(map[string]bool)
	for _, entry := range entries {
		if entry.Project != "" {
			projectSet[entry.Project] = true
		}
	}

	projects := make([]string, 0, len(projectSet))
	for project := range projectSet {
		projects = append(projects, project)
	}

	sort.Strings(projects)
	return projects, nil
}

// GetConversation 获取完整对话
func (s *Storage) GetConversation(sessionID string) ([]ConversationMessage, error) {
	key := "getConversation:" + sessionID
	mu := s.getDedupeLock(key)
	mu.Lock()
	defer mu.Unlock()

	filePath, err := s.findSessionFile(sessionID)
	if err != nil {
		return []ConversationMessage{}, nil
	}

	data, err := os.ReadFile(filePath)
	if err != nil {
		return nil, err
	}

	lines := strings.Split(strings.TrimSpace(string(data)), "\n")
	messages := make([]ConversationMessage, 0, len(lines))
	var summaries []ConversationMessage

	for _, line := range lines {
		if line == "" {
			continue
		}
		var msg ConversationMessage
		if err := json.Unmarshal([]byte(line), &msg); err != nil {
			// 跳过格式错误的行
			continue
		}

		if msg.Type == "user" || msg.Type == "assistant" {
			messages = append(messages, msg)
		} else if msg.Type == "summary" {
			summaries = append(summaries, msg)
		}
	}

	// summary 放在最前面
	if len(summaries) > 0 {
		messages = append(summaries, messages...)
	}

	return messages, nil
}

// GetConversationStream 获取对话流（增量读取）
func (s *Storage) GetConversationStream(sessionID string, fromOffset int64) (*StreamResult, error) {
	filePath, err := s.findSessionFile(sessionID)
	if err != nil {
		return &StreamResult{Messages: []ConversationMessage{}, NextOffset: 0}, nil
	}

	info, err := os.Stat(filePath)
	if err != nil {
		return &StreamResult{Messages: []ConversationMessage{}, NextOffset: fromOffset}, nil
	}

	fileSize := info.Size()
	if fromOffset >= fileSize {
		return &StreamResult{Messages: []ConversationMessage{}, NextOffset: fromOffset}, nil
	}

	file, err := os.Open(filePath)
	if err != nil {
		return &StreamResult{Messages: []ConversationMessage{}, NextOffset: fromOffset}, nil
	}
	defer file.Close()

	// 从指定偏移量开始读取
	if _, err := file.Seek(fromOffset, 0); err != nil {
		return &StreamResult{Messages: []ConversationMessage{}, NextOffset: fromOffset}, nil
	}

	messages := []ConversationMessage{}
	scanner := bufio.NewScanner(file)
	var bytesConsumed int64

	for scanner.Scan() {
		line := scanner.Text()
		lineBytes := int64(len(scanner.Bytes()) + 1) // +1 for newline

		if strings.TrimSpace(line) != "" {
			var msg ConversationMessage
			if err := json.Unmarshal([]byte(line), &msg); err != nil {
				// 遇到解析错误，停止读取
				break
			}

			if msg.Type == "user" || msg.Type == "assistant" {
				messages = append(messages, msg)
			}
			bytesConsumed += lineBytes
		} else {
			bytesConsumed += lineBytes
		}
	}

	actualOffset := fromOffset + bytesConsumed
	nextOffset := actualOffset
	if actualOffset > fileSize {
		nextOffset = fileSize
	}

	return &StreamResult{
		Messages:   messages,
		NextOffset: nextOffset,
	}, nil
}

// getDedupeLock 获取去重锁
func (s *Storage) getDedupeLock(key string) *sync.Mutex {
	actual, _ := s.dedupeMap.LoadOrStore(key, &sync.Mutex{})
	return actual.(*sync.Mutex)
}

// ======================== 文件监控实现 ========================

// Watcher 文件监控器
type Watcher struct {
	watcher               *fsnotify.Watcher
	historyChangeHandlers []func()
	sessionChangeHandlers []func(sessionID, filePath string)
	debounceTimers        sync.Map // map[string]*time.Timer
	debounceDuration      time.Duration
	mu                    sync.RWMutex
}

// NewWatcher 创建新的文件监控器
func NewWatcher() *Watcher {
	return &Watcher{
		debounceDuration: 20 * time.Millisecond,
	}
}

// Start 启动文件监控
func (w *Watcher) Start(claudeDir string) error {
	var err error
	w.watcher, err = fsnotify.NewWatcher()
	if err != nil {
		return err
	}

	historyPath := filepath.Join(claudeDir, "history.jsonl")
	projectsDir := filepath.Join(claudeDir, "projects")

	// 监控 history.jsonl
	if err := w.watcher.Add(historyPath); err != nil {
		// 文件可能还不存在，忽略错误
	}

	// 监控 projects 目录
	if err := w.watcher.Add(projectsDir); err != nil {
		// 目录可能还不存在，忽略错误
	}

	// 监控 projects 下的子目录
	entries, err := os.ReadDir(projectsDir)
	if err == nil {
		for _, entry := range entries {
			if entry.IsDir() {
				subDir := filepath.Join(projectsDir, entry.Name())
				w.watcher.Add(subDir) // 忽略错误
			}
		}
	}

	// 启动事件处理协程
	go w.handleEvents()

	return nil
}

// handleEvents 处理文件系统事件
func (w *Watcher) handleEvents() {
	for {
		select {
		case event, ok := <-w.watcher.Events:
			if !ok {
				return
			}
			if event.Op&(fsnotify.Write|fsnotify.Create) != 0 {
				w.handleChange(event.Name)
			}
		case err, ok := <-w.watcher.Errors:
			if !ok {
				return
			}
			log.Println("监控器错误:", err)
		}
	}
}

// handleChange 处理文件变化（带防抖）
func (w *Watcher) handleChange(path string) {
	if timer, ok := w.debounceTimers.Load(path); ok {
		timer.(*time.Timer).Stop()
	}

	timer := time.AfterFunc(w.debounceDuration, func() {
		w.debounceTimers.Delete(path)
		w.emitChange(path)
	})

	w.debounceTimers.Store(path, timer)
}

// emitChange 触发变化事件
func (w *Watcher) emitChange(path string) {
	w.mu.RLock()
	defer w.mu.RUnlock()

	if strings.HasSuffix(path, "history.jsonl") {
		for _, handler := range w.historyChangeHandlers {
			handler()
		}
	} else if strings.HasSuffix(path, ".jsonl") {
		sessionID := strings.TrimSuffix(filepath.Base(path), ".jsonl")
		for _, handler := range w.sessionChangeHandlers {
			handler(sessionID, path)
		}
	}
}

// OnHistoryChange 注册历史变化回调
func (w *Watcher) OnHistoryChange(handler func()) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.historyChangeHandlers = append(w.historyChangeHandlers, handler)
}

// OnSessionChange 注册会话变化回调
func (w *Watcher) OnSessionChange(handler func(sessionID, filePath string)) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.sessionChangeHandlers = append(w.sessionChangeHandlers, handler)
}

// Stop 停止文件监控
func (w *Watcher) Stop() {
	if w.watcher != nil {
		w.watcher.Close()
	}

	w.debounceTimers.Range(func(key, value interface{}) bool {
		value.(*time.Timer).Stop()
		return true
	})
}

// ======================== HTTP 服务器实现 ========================

// Server HTTP 服务器
type Server struct {
	storage    *Storage
	watcher    *Watcher
	httpServer *http.Server
	port       int
	dev        bool
	shouldOpen bool
}

// NewServer 创建新的 HTTP 服务器
func NewServer(storage *Storage, watcher *Watcher, port int, dev, shouldOpen bool) *Server {
	return &Server{
		storage:    storage,
		watcher:    watcher,
		port:       port,
		dev:        dev,
		shouldOpen: shouldOpen,
	}
}

// Start 启动服务器
func (s *Server) Start() error {
	mux := http.NewServeMux()

	// API 路由
	mux.HandleFunc("/api/sessions", s.handleSessions)
	mux.HandleFunc("/api/projects", s.handleProjects)
	mux.HandleFunc("/api/sessions/stream", s.handleSessionsStream)
	mux.HandleFunc("/api/conversation/", s.handleConversationRoutes)

	// 静态文件服务
	webFS, err := fs.Sub(webFiles, "dist/web")
	if err != nil {
		return fmt.Errorf("无法访问嵌入的前端资源: %v", err)
	}
	fileServer := http.FileServer(http.FS(webFS))
	mux.Handle("/", fileServer)

	s.httpServer = &http.Server{
		Addr:    fmt.Sprintf(":%d", s.port),
		Handler: s.corsMiddleware(mux),
	}

	// 自动打开浏览器功能已禁用
	// if !s.dev && s.shouldOpen {
	// 	url := fmt.Sprintf("http://localhost:%d/", s.port)
	// 	go openBrowser(url)
	// }

	url := fmt.Sprintf("http://0.0.0.0:%d/", s.port)
	if s.dev {
		url = "http://localhost:8888/"
	}
	fmt.Printf("\n  claude-history 正在运行于 %s\n\n", url)

	if err := s.httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		return err
	}

	return nil
}

// Stop 停止服务器
func (s *Server) Stop() {
	if s.httpServer != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		s.httpServer.Shutdown(ctx)
	}
}

// corsMiddleware CORS 中间件
func (s *Server) corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if s.dev {
			w.Header().Set("Access-Control-Allow-Origin", "http://localhost:8888")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type")

			if r.Method == "OPTIONS" {
				w.WriteHeader(http.StatusOK)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

// handleSessions 处理 /api/sessions 请求
func (s *Server) handleSessions(w http.ResponseWriter, r *http.Request) {
	sessions, err := s.storage.GetSessions()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(sessions)
}

// handleProjects 处理 /api/projects 请求
func (s *Server) handleProjects(w http.ResponseWriter, r *http.Request) {
	projects, err := s.storage.GetProjects()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(projects)
}

// handleSessionsStream 处理 /api/sessions/stream SSE 请求
func (s *Server) handleSessionsStream(w http.ResponseWriter, r *http.Request) {
	// 设置 SSE 响应头
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")

	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "不支持流式传输", http.StatusInternalServerError)
		return
	}

	ctx := r.Context()
	knownSessions := make(map[string]int64)

	// 发送初始会话列表
	sessions, err := s.storage.GetSessions()
	if err == nil {
		for _, session := range sessions {
			knownSessions[session.ID] = session.Timestamp
		}
		data, _ := json.Marshal(sessions)
		fmt.Fprintf(w, "event: sessions\ndata: %s\n\n", data)
		flusher.Flush()
	}

	// 监听历史变化
	historyChangeChan := make(chan struct{}, 1)
	handler := func() {
		select {
		case historyChangeChan <- struct{}{}:
		default:
		}
	}
	s.watcher.OnHistoryChange(handler)

	// 定时心跳
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-historyChangeChan:
			sessions, err := s.storage.GetSessions()
			if err != nil {
				continue
			}

			newOrUpdated := []Session{}
			for _, session := range sessions {
				if timestamp, exists := knownSessions[session.ID]; !exists || timestamp != session.Timestamp {
					newOrUpdated = append(newOrUpdated, session)
				}
				knownSessions[session.ID] = session.Timestamp
			}

			if len(newOrUpdated) > 0 {
				data, _ := json.Marshal(newOrUpdated)
				fmt.Fprintf(w, "event: sessionsUpdate\ndata: %s\n\n", data)
				flusher.Flush()
			}
		case <-ticker.C:
			heartbeat := map[string]int64{"timestamp": time.Now().UnixMilli()}
			data, _ := json.Marshal(heartbeat)
			fmt.Fprintf(w, "event: heartbeat\ndata: %s\n\n", data)
			flusher.Flush()
		}
	}
}

// handleConversationRoutes 处理对话相关路由
func (s *Server) handleConversationRoutes(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api/conversation/")
	parts := strings.Split(path, "/")

	if len(parts) == 0 || parts[0] == "" {
		http.Error(w, "无效的会话ID", http.StatusBadRequest)
		return
	}

	sessionID := parts[0]

	if len(parts) == 2 && parts[1] == "stream" {
		s.handleConversationStream(w, r, sessionID)
	} else {
		s.handleConversation(w, r, sessionID)
	}
}

// handleConversation 处理 /api/conversation/:id 请求
func (s *Server) handleConversation(w http.ResponseWriter, r *http.Request, sessionID string) {
	messages, err := s.storage.GetConversation(sessionID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(messages)
}

// handleConversationStream 处理 /api/conversation/:id/stream SSE 请求
func (s *Server) handleConversationStream(w http.ResponseWriter, r *http.Request, sessionID string) {
	// 设置 SSE 响应头
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")

	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "不支持流式传输", http.StatusInternalServerError)
		return
	}

	ctx := r.Context()

	// 获取初始 offset
	offsetParam := r.URL.Query().Get("offset")
	var offset int64
	if offsetParam != "" {
		fmt.Sscanf(offsetParam, "%d", &offset)
	}

	// 发送初始消息
	result, err := s.storage.GetConversationStream(sessionID, offset)
	if err == nil {
		offset = result.NextOffset
		data, _ := json.Marshal(result.Messages)
		fmt.Fprintf(w, "event: messages\ndata: %s\n\n", data)
		flusher.Flush()
	}

	// 监听会话变化
	sessionChangeChan := make(chan struct{}, 1)
	handler := func(changedSessionID, _ string) {
		if changedSessionID == sessionID {
			select {
			case sessionChangeChan <- struct{}{}:
			default:
			}
		}
	}
	s.watcher.OnSessionChange(handler)

	// 定时心跳
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-sessionChangeChan:
			result, err := s.storage.GetConversationStream(sessionID, offset)
			if err != nil {
				continue
			}

			offset = result.NextOffset
			if len(result.Messages) > 0 {
				data, _ := json.Marshal(result.Messages)
				fmt.Fprintf(w, "event: messages\ndata: %s\n\n", data)
				flusher.Flush()
			}
		case <-ticker.C:
			heartbeat := map[string]int64{"timestamp": time.Now().UnixMilli()}
			data, _ := json.Marshal(heartbeat)
			fmt.Fprintf(w, "event: heartbeat\ndata: %s\n\n", data)
			flusher.Flush()
		}
	}
}

// ======================== 工具函数 ========================

// abs64 返回 int64 的绝对值
func abs64(n int64) int64 {
	if n < 0 {
		return -n
	}
	return n
}

// openBrowser 在默认浏览器中打开 URL
func openBrowser(url string) {
	var cmd *exec.Cmd

	switch runtime.GOOS {
	case "linux":
		cmd = exec.Command("xdg-open", url)
	case "darwin":
		cmd = exec.Command("open", url)
	case "windows":
		cmd = exec.Command("cmd", "/c", "start", url)
	default:
		log.Printf("无法在此平台打开浏览器: %s\n", runtime.GOOS)
		return
	}

	if err := cmd.Start(); err != nil {
		log.Printf("打开浏览器失败: %v\n", err)
	}
}

// ======================== 主函数 ========================

func main() {
	// 命令行参数
	port := flag.Int("port", 8888, "监听端口")
	portShort := flag.Int("p", 8888, "监听端口（简写）")
	claudeDir := flag.String("dir", "", "Claude 目录路径")
	claudeDirShort := flag.String("d", "", "Claude 目录路径（简写）")
	dev := flag.Bool("dev", false, "开发模式（启用 CORS）")
	noOpen := flag.Bool("no-open", false, "不自动打开浏览器")
	version := flag.Bool("version", false, "显示版本信息")
	versionShort := flag.Bool("V", false, "显示版本信息（简写）")

	flag.Parse()

	// 处理版本号
	if *version || *versionShort {
		fmt.Println("claude-run 0.2.0")
		return
	}

	// 合并参数
	finalPort := *port
	if *portShort != 8888 {
		finalPort = *portShort
	}

	finalClaudeDir := *claudeDir
	if finalClaudeDir == "" && *claudeDirShort != "" {
		finalClaudeDir = *claudeDirShort
	}

	shouldOpen := !*noOpen

	// 创建存储和监控器
	storage := NewStorage(finalClaudeDir)
	watcher := NewWatcher()

	// 加载存储
	if err := storage.LoadStorage(); err != nil {
		log.Fatal("加载存储失败:", err)
	}

	// 启动文件监控
	if err := watcher.Start(storage.claudeDir); err != nil {
		log.Fatal("启动文件监控失败:", err)
	}

	// 监听历史变化，使缓存失效
	watcher.OnHistoryChange(func() {
		storage.InvalidateHistoryCache()
	})

	// 监听会话变化，更新文件索引
	watcher.OnSessionChange(func(sessionID, filePath string) {
		storage.AddToFileIndex(sessionID, filePath)
	})

	// 创建并启动服务器
	server := NewServer(storage, watcher, finalPort, *dev, shouldOpen)

	// 信号处理
	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, os.Interrupt, syscall.SIGTERM)

	go func() {
		<-sigChan
		fmt.Println("\n正在关闭...")
		watcher.Stop()
		server.Stop()
		os.Exit(0)
	}()

	// 启动服务器
	if err := server.Start(); err != nil {
		log.Fatal("启动服务器失败:", err)
	}
}
