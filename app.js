// Setup PDF.js Global Worker
const PDF_JS_VERSION = '3.4.120';
if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDF_JS_VERSION}/pdf.worker.min.js`;
}

// --- STATE MANAGEMENT ---
const state = {
    apiKey: localStorage.getItem('gemini_api_key') || '',
    model: localStorage.getItem('gemini_model') || 'gemini-2.5-flash',
    customPrompt: localStorage.getItem('gemini_custom_prompt') || getDefaultPrompt(),
    
    currentView: 'dashboard',
    activeExam: null,           // { title, description, questions: [...] }
    userAnswers: [],            // Array of selected option indices (or arrays for multi-response, or strings for short-answer)
    flaggedQuestions: [],       // Array of booleans
    currentQuestionIndex: 0,
    
    timeLeft: 0,                // in seconds
    timerInterval: null,
    timeTaken: 0,               // in seconds
    
    uploadedFile: null,
    parsedText: '',
    
    examHistory: JSON.parse(localStorage.getItem('ai_quiz_history')) || [],
    
    // For confirm modal callback
    confirmCallback: null
};

// Default Prompt for AI Question Extraction
function getDefaultPrompt() {
    return `Bạn là một chuyên gia AI chuyên trích xuất và biên soạn đề thi từ tài liệu thô. Hãy phân tích kỹ văn bản được cung cấp (văn bản được trích xuất từ file đề thi PDF). Nhiệm vụ của bạn là trích xuất các câu hỏi trắc nghiệm, câu hỏi trắc nghiệm nhiều đáp án đúng, câu hỏi đúng/sai và câu hỏi trả lời ngắn kèm đáp án và lời giải chi tiết.

Yêu cầu quan trọng:
1. Nhận diện và hỗ trợ 4 loại câu hỏi:
   - 'multiple-choice' (trắc nghiệm 1 đáp án đúng): câu hỏi có 4 lựa chọn (A, B, C, D).
   - 'multiple-response' (trắc nghiệm nhiều đáp án đúng): câu hỏi có nhiều phương án đúng.
   - 'true-false' (đúng sai): câu hỏi chọn Đúng hoặc Sai. Mảng options bắt buộc là ["Đúng", "Sai"].
   - 'short-answer' (trả lời ngắn): câu hỏi yêu cầu điền từ/số/cụm từ ngắn. Mảng options là mảng rỗng [].
2. Trích xuất bảng biểu: Nếu trong đề bài hoặc câu hỏi có bảng số liệu hoặc bảng thông tin, bạn BẮT BUỘC phải chuyển đổi bảng đó sang định dạng Markdown chuẩn (ví dụ: | Cột 1 | Cột 2 |\\n|---|---|\\n| Dòng 1 | Dòng 2 |) và đặt nó trực tiếp bên trong chuỗi \`questionText\`.
3. Xác định đáp án đúng:
   - Đối với 'multiple-choice' và 'true-false': correctAnswerIndices là mảng chứa đúng 1 chỉ số index của đáp án đúng (ví dụ: [1]). correctAnswerText là nội dung chữ của đáp án đó.
   - Đối với 'multiple-response': correctAnswerIndices là mảng chứa tất cả chỉ số đáp án đúng (ví dụ: [0, 2] nghĩa là A và C đúng). correctAnswerText là các đáp án đúng viết dưới dạng chữ phân tách bằng dấu phẩy (ví dụ: 'A, C').
   - Đối với 'short-answer': correctAnswerIndices để là mảng rỗng []. correctAnswerText là đáp án ngắn chính xác cần điền.
4. Lời giải chi tiết (explanation): Viết lời giải thích ngắn gọn bằng tiếng Việt giải thích lý do đáp án đó là đúng và lý do các đáp án khác sai.
5. Tên tiêu đề (title) của đề thi nên được lấy từ phần đầu văn bản hoặc tự đặt ngắn gọn phù hợp với nội dung bài học. Phần mô tả (description) tóm tắt ngắn nội dung đề thi.`;
}

// --- DOM ELEMENTS ---
const DOM = {
    // Sidebar
    navDashboard: document.getElementById('nav-dashboard'),
    navHistory: document.getElementById('nav-history'),
    navSettingsBtn: document.getElementById('nav-settings-btn'),
    themeToggleBtn: document.getElementById('theme-toggle-btn'),
    apiStatusIndicator: document.getElementById('api-status-indicator'),
    mobileSidebarToggle: document.getElementById('mobile-sidebar-toggle'),
    sidebar: document.querySelector('.sidebar'),
    currentViewTitle: document.getElementById('current-view-title'),
    quickSettingsBtn: document.getElementById('quick-settings-btn'),
    
    // Views
    viewDashboard: document.getElementById('view-dashboard'),
    viewQuiz: document.getElementById('view-quiz'),
    viewResults: document.getElementById('view-results'),
    viewHistory: document.getElementById('view-history'),
    
    // Dashboard / Upload
    pdfDragZone: document.getElementById('pdf-drag-zone'),
    pdfFileInput: document.getElementById('pdf-file-input'),
    filePreview: document.getElementById('file-preview'),
    previewFileName: document.getElementById('preview-file-name'),
    previewFileSize: document.getElementById('preview-file-size'),
    clearFileBtn: document.getElementById('clear-file-btn'),
    configTimeLimit: document.getElementById('config-time-limit'),
    configQuestionsCount: document.getElementById('config-questions-count'),
    generateExamBtn: document.getElementById('generate-exam-btn'),
    
    // Processing Overlay
    processingModal: document.getElementById('processing-modal'),
    processingStatusTitle: document.getElementById('processing-status-title'),
    processingStatusDesc: document.getElementById('processing-status-desc'),
    processingProgressBar: document.getElementById('processing-progress-bar'),
    stepPdf: document.getElementById('step-pdf'),
    stepAi: document.getElementById('step-ai'),
    stepRender: document.getElementById('step-render'),
    
    // Quiz View
    activeQuizTitle: document.getElementById('active-quiz-title'),
    currentQuestionIndicator: document.getElementById('current-question-indicator'),
    totalQuestionsIndicator: document.getElementById('total-questions-indicator'),
    quizTimer: document.getElementById('quiz-timer'),
    quizProgressBarFill: document.getElementById('quiz-progress-bar-fill'),
    questionCardContainer: document.getElementById('question-card-container'),
    cardQuestionNum: document.getElementById('card-question-num'),
    flagQuestionBtn: document.getElementById('flag-question-btn'),
    cardQuestionText: document.getElementById('card-question-text'),
    cardOptionsContainer: document.getElementById('card-options-container'),
    quizPrevBtn: document.getElementById('quiz-prev-btn'),
    quizNextBtn: document.getElementById('quiz-next-btn'),
    questionNavGrid: document.getElementById('question-nav-grid'),
    submitQuizBtn: document.getElementById('submit-quiz-btn'),
    exitQuizBtn: document.getElementById('exit-quiz-btn'),
    
    // Results View
    resultsExamTitle: document.getElementById('results-exam-title'),
    resultsScoreCircle: document.getElementById('results-score-circle'),
    resultsScoreNumber: document.getElementById('results-score-number'),
    resultsStatPercent: document.getElementById('results-stat-percent'),
    resultsStatCorrect: document.getElementById('results-stat-correct'),
    resultsStatWrong: document.getElementById('results-stat-wrong'),
    resultsStatTime: document.getElementById('results-stat-time'),
    btnRetakeExam: document.getElementById('btn-retake-exam'),
    btnResultsToDashboard: document.getElementById('btn-results-to-dashboard'),
    btnExportExam: document.getElementById('btn-export-exam'),
    resultsReviewList: document.getElementById('results-review-list'),
    
    // History View
    btnClearAllHistory: document.getElementById('btn-clear-all-history'),
    historyEmptyState: document.getElementById('history-empty-state'),
    historyListWrapper: document.getElementById('history-list-wrapper'),
    historyItemsGrid: document.getElementById('history-items-grid'),
    emptyHistoryBtnGotoCreate: document.getElementById('empty-history-btn-goto-create'),
    
    // Settings Modal
    settingsModal: document.getElementById('settings-modal'),
    closeSettingsBtn: document.getElementById('close-settings-btn'),
    settingsForm: document.getElementById('settings-form'),
    settingsApiKey: document.getElementById('settings-api-key'),
    toggleKeyVisibility: document.getElementById('toggle-key-visibility'),
    eyeIcon: document.getElementById('eye-icon'),
    eyeOffIcon: document.getElementById('eye-off-icon'),
    settingsModel: document.getElementById('settings-model'),
    settingsPrompt: document.getElementById('settings-prompt'),
    settingsResetPrompt: document.getElementById('settings-reset-prompt'),
    
    // Confirm Dialog
    confirmModal: document.getElementById('confirm-modal'),
    confirmTitle: document.getElementById('confirm-title'),
    confirmDesc: document.getElementById('confirm-desc'),
    confirmBtnCancel: document.getElementById('confirm-btn-cancel'),
    confirmBtnOk: document.getElementById('confirm-btn-ok')
};

// --- INITIALIZATION ---
function init() {
    registerEventListeners();
    updateApiStatusIndicator();
    loadSettingsIntoInputs();
    
    // Normalize loaded history
    if (Array.isArray(state.examHistory)) {
        state.examHistory.forEach(item => {
            if (item.examData) {
                item.examData = normalizeExam(item.examData);
            }
        });
    }
    
    renderHistory();
    lucide.createIcons();
}

// --- VIEW NAVIGATION ---
function switchView(viewName) {
    // Stop timers if leaving quiz
    if (state.currentView === 'quiz' && viewName !== 'quiz') {
        clearInterval(state.timerInterval);
    }

    state.currentView = viewName;
    
    // Update view panels visibility
    const views = [DOM.viewDashboard, DOM.viewQuiz, DOM.viewResults, DOM.viewHistory];
    views.forEach(view => view.classList.remove('active'));
    
    // Set active class on view panel
    if (viewName === 'dashboard') {
        DOM.viewDashboard.classList.add('active');
        DOM.currentViewTitle.textContent = "Tạo Đề Thi Mới";
    } else if (viewName === 'quiz') {
        DOM.viewQuiz.classList.add('active');
        DOM.currentViewTitle.textContent = "Phòng Thi Trực Tuyến";
    } else if (viewName === 'results') {
        DOM.viewResults.classList.add('active');
        DOM.currentViewTitle.textContent = "Kết Quả Luyện Tập";
    } else if (viewName === 'history') {
        DOM.viewHistory.classList.add('active');
        DOM.currentViewTitle.textContent = "Lịch Sử Luyện Đề";
    }
    
    // Update navigation active states
    const navItems = [DOM.navDashboard, DOM.navHistory];
    navItems.forEach(item => item.classList.remove('active'));
    
    if (viewName === 'dashboard') DOM.navDashboard.classList.add('active');
    if (viewName === 'history') DOM.navHistory.classList.add('active');
    
    // Close mobile sidebar on navigate
    DOM.sidebar.classList.remove('open');
}

// --- CONFIRMATION DIALOG ---
function showConfirmDialog(title, description, onConfirm) {
    DOM.confirmTitle.textContent = title;
    DOM.confirmDesc.textContent = description;
    state.confirmCallback = onConfirm;
    DOM.confirmModal.classList.remove('hidden');
}

function hideConfirmDialog() {
    DOM.confirmModal.classList.add('hidden');
    state.confirmCallback = null;
}

// --- THEME TOGGLE ---
function toggleTheme() {
    const isDark = document.body.classList.contains('dark-theme');
    const label = DOM.themeToggleBtn.querySelector('.theme-label');
    
    if (isDark) {
        document.body.classList.remove('dark-theme');
        document.body.classList.add('light-theme');
        label.textContent = "Giao diện sáng";
        localStorage.setItem('theme', 'light');
    } else {
        document.body.classList.remove('light-theme');
        document.body.classList.add('dark-theme');
        label.textContent = "Giao diện tối";
        localStorage.setItem('theme', 'dark');
    }
}

// Load saved theme
const savedTheme = localStorage.getItem('theme');
if (savedTheme === 'light') {
    document.body.classList.remove('dark-theme');
    document.body.classList.add('light-theme');
    setTimeout(() => {
        const label = DOM.themeToggleBtn.querySelector('.theme-label');
        if (label) label.textContent = "Giao diện sáng";
    }, 100);
}

// --- SETTINGS MANAGEMENT ---
function updateApiStatusIndicator() {
    const indicator = DOM.apiStatusIndicator;
    const dot = indicator.querySelector('.status-dot');
    const txt = indicator.querySelector('.status-text');
    
    if (state.apiKey && state.apiKey.trim().length > 10) {
        dot.className = "status-dot success";
        txt.textContent = "Đã cấu hình API Key";
        DOM.generateExamBtn.disabled = !state.uploadedFile;
    } else {
        dot.className = "status-dot warning";
        txt.textContent = "Chưa cấu hình API Key";
        DOM.generateExamBtn.disabled = true;
    }
}

function loadSettingsIntoInputs() {
    DOM.settingsApiKey.value = state.apiKey;
    DOM.settingsModel.value = state.model;
    DOM.settingsPrompt.value = state.customPrompt;
}

function saveSettings(e) {
    if (e) e.preventDefault();
    
    state.apiKey = DOM.settingsApiKey.value.trim();
    state.model = DOM.settingsModel.value;
    state.customPrompt = DOM.settingsPrompt.value.trim();
    
    localStorage.setItem('gemini_api_key', state.apiKey);
    localStorage.setItem('gemini_model', state.model);
    localStorage.setItem('gemini_custom_prompt', state.customPrompt);
    
    updateApiStatusIndicator();
    DOM.settingsModal.classList.add('hidden');
    
    showToast("Đã lưu cấu hình thành công!");
}

function resetDefaultPrompt() {
    DOM.settingsPrompt.value = getDefaultPrompt();
}

// Simple Toast Notification
function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.style.position = 'fixed';
    toast.style.bottom = '24px';
    toast.style.right = '24px';
    toast.style.padding = '12px 24px';
    toast.style.borderRadius = '8px';
    toast.style.color = '#ffffff';
    toast.style.fontWeight = '600';
    toast.style.zIndex = '999';
    toast.style.boxShadow = '0 4px 12px rgba(0,0,0,0.15)';
    toast.style.animation = 'fadeIn 0.2s forwards';
    
    if (type === 'success') {
        toast.style.backgroundColor = '#10b981';
    } else {
        toast.style.backgroundColor = '#ef4444';
    }
    
    toast.textContent = message;
    document.body.appendChild(toast);
    
    setTimeout(() => {
        toast.style.animation = 'fadeIn 0.2s reverse forwards';
        setTimeout(() => toast.remove(), 200);
    }, 3000);
}

// --- FILE UPLOAD & PARSING ---
function handleDragOver(e) {
    e.preventDefault();
    DOM.pdfDragZone.classList.add('dragover');
}

function handleDragLeave() {
    DOM.pdfDragZone.classList.remove('dragover');
}

function handleDrop(e) {
    e.preventDefault();
    DOM.pdfDragZone.classList.remove('dragover');
    
    if (e.dataTransfer.files.length > 0) {
        processUploadedFile(e.dataTransfer.files[0]);
    }
}

function handleFileSelect(e) {
    if (e.target.files.length > 0) {
        processUploadedFile(e.target.files[0]);
    }
}

function processUploadedFile(file) {
    if (file.type !== 'application/pdf') {
        showToast("Định dạng file không hợp lệ! Vui lòng tải lên file PDF.", "error");
        return;
    }
    
    state.uploadedFile = file;
    
    // Render file preview UI
    DOM.previewFileName.textContent = file.name;
    DOM.previewFileSize.textContent = formatBytes(file.size);
    
    DOM.pdfDragZone.classList.add('hidden');
    DOM.filePreview.classList.remove('hidden');
    
    // Enable button if API key is set
    updateApiStatusIndicator();
}

function clearUploadedFile() {
    state.uploadedFile = null;
    state.parsedText = '';
    
    DOM.pdfFileInput.value = '';
    DOM.filePreview.classList.add('hidden');
    DOM.pdfDragZone.classList.remove('hidden');
    DOM.generateExamBtn.disabled = true;
}

function formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

// PDF Text Extraction Routine
async function extractTextFromPDF(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = async function(e) {
            try {
                const typedarray = new Uint8Array(e.target.result);
                
                // Initialize PDFJS
                if (!window.pdfjsLib) {
                    throw new Error("Không thể tải thư viện PDF.js. Vui lòng kiểm tra kết nối mạng.");
                }
                
                const loadingTask = window.pdfjsLib.getDocument({ data: typedarray });
                
                // Track progress
                loadingTask.onProgress = function(progressData) {
                    if (progressData.total > 0) {
                        const pct = Math.round((progressData.loaded / progressData.total) * 100);
                        updateLoadingProgress(pct * 0.3, `Đang tải tài liệu: ${pct}%`); // PDF loading is first 30%
                    }
                };

                const pdf = await loadingTask.promise;
                let fullText = '';
                const totalPages = pdf.numPages;
                
                // Read page text
                for (let i = 1; i <= totalPages; i++) {
                    updateLoadingProgress(30 + Math.round((i / totalPages) * 60), `Đang trích xuất chữ: Trang ${i}/${totalPages}`);
                    const page = await pdf.getPage(i);
                    const textContent = await page.getTextContent();
                    const pageText = textContent.items.map(item => item.str).join(' ');
                    fullText += pageText + '\n\n';
                }
                
                if (!fullText.trim()) {
                    throw new Error("Không tìm thấy văn bản trong PDF. Tài liệu có thể chứa ảnh chụp scan chưa qua OCR.");
                }
                
                resolve(fullText);
            } catch (err) {
                reject(err);
            }
        };
        reader.onerror = () => reject(new Error("Lỗi khi đọc file tài liệu."));
        reader.readAsArrayBuffer(file);
    });
}

function updateLoadingProgress(percentage, text, title = null) {
    DOM.processingProgressBar.style.width = `${percentage}%`;
    DOM.processingStatusDesc.textContent = text;
    if (title) DOM.processingStatusTitle.textContent = title;
}

// --- GENERATING THE EXAM ---
async function startExamGeneration() {
    if (!state.uploadedFile) return;
    if (!state.apiKey) {
        showToast("Vui lòng nhập Gemini API Key trong phần cấu hình!", "error");
        DOM.settingsModal.classList.remove('hidden');
        return;
    }
    
    // Show Loading Modal
    DOM.processingModal.classList.remove('hidden');
    updateLoadingProgress(5, "Chuẩn bị đọc file PDF...", "Đang xử lý tài liệu...");
    
    DOM.stepPdf.className = "prog-step active";
    DOM.stepAi.className = "prog-step";
    DOM.stepRender.className = "prog-step";

    try {
        // Step 1: Extract PDF
        const text = await extractTextFromPDF(state.uploadedFile);
        state.parsedText = text;
        
        DOM.stepPdf.className = "prog-step completed";
        DOM.stepAi.className = "prog-step active";
        updateLoadingProgress(90, "Đang gửi dữ liệu tới Gemini AI để trích xuất đề thi...", "AI đang phân tích...");

        // Step 2: Request from Gemini
        const questionsLimit = parseInt(DOM.configQuestionsCount.value) || 0;
        const examData = await requestExamFromGemini(text, questionsLimit);
        
        DOM.stepAi.className = "prog-step completed";
        DOM.stepRender.className = "prog-step active";
        updateLoadingProgress(98, "Đang tạo sơ đồ thi và đồng bộ...", "Đang chuẩn bị đề...");

        // Step 3: Parse and Init Quiz
        state.activeExam = normalizeExam(examData);
        state.activeExam.questions = shuffleArray(state.activeExam.questions);
        
        // Save current PDF name to exam data
        state.activeExam.fileName = state.uploadedFile.name;
        
        // Setup state variables based on question types
        state.userAnswers = state.activeExam.questions.map(q => {
            if (q.type === 'multiple-response') return [];
            if (q.type === 'short-answer') return '';
            return null;
        });
        state.flaggedQuestions = new Array(state.activeExam.questions.length).fill(false);
        state.currentQuestionIndex = 0;
        
        // Set time limit
        const minutes = parseInt(DOM.configTimeLimit.value) || 15;
        state.totalDuration = minutes * 60;
        state.timeLeft = state.totalDuration;
        state.timeTaken = 0;

        // Render quiz layout
        initQuizView();
        
        DOM.stepRender.className = "prog-step completed";
        updateLoadingProgress(100, "Xong! Bắt đầu thi thôi.", "Hoàn tất!");
        
        setTimeout(() => {
            DOM.processingModal.classList.add('hidden');
            switchView('quiz');
            startQuizTimer();
        }, 800);
        
    } catch (error) {
        console.error(error);
        DOM.processingModal.classList.add('hidden');
        showToast(error.message || "Có lỗi xảy ra trong quá trình xử lý đề thi.", "error");
    }
}

// Request content from Gemini REST API
async function requestExamFromGemini(pdfText, limit) {
    const apiKey = state.apiKey;
    const model = state.model;
    
    // Construct Prompt
    let limitPhrase = limit > 0 ? `Hãy trích xuất tối đa ${limit} câu hỏi.` : `Hãy trích xuất TOÀN BỘ câu hỏi tìm thấy trong tài liệu.`;
    
    const userPrompt = `Dưới đây là nội dung văn bản trích xuất từ file PDF bài tập/đề thi.
${limitPhrase}

Nội dung PDF:
---
${pdfText}
---`;

    const requestBody = {
        contents: [
            {
                parts: [
                    { text: userPrompt }
                ]
            }
        ],
        generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
                type: "OBJECT",
                properties: {
                    title: { type: "STRING" },
                    description: { type: "STRING" },
                    questions: {
                        type: "ARRAY",
                        items: {
                            type: "OBJECT",
                            properties: {
                                type: { 
                                    type: "STRING",
                                    enum: ["multiple-choice", "multiple-response", "true-false", "short-answer"]
                                },
                                questionText: { type: "STRING" },
                                options: {
                                    type: "ARRAY",
                                    items: { type: "STRING" }
                                },
                                correctAnswerIndices: {
                                    type: "ARRAY",
                                    items: { type: "INTEGER" }
                                },
                                correctAnswerText: { type: "STRING" },
                                explanation: { type: "STRING" }
                            },
                            required: ["type", "questionText", "options", "correctAnswerIndices", "correctAnswerText", "explanation"]
                        }
                    }
                },
                required: ["title", "description", "questions"]
            }
        },
        systemInstruction: {
            parts: [
                { text: state.customPrompt }
            ]
        }
    };

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    
    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestBody)
        });

        if (!response.ok) {
            const errJson = await response.json().catch(() => ({}));
            const errMsg = errJson.error?.message || `HTTP ${response.status} ${response.statusText}`;
            throw new Error(`Gemini API Error: ${errMsg}`);
        }

        const data = await response.json();
        
        // Extract output JSON
        const candidates = data.candidates;
        if (!candidates || candidates.length === 0) {
            throw new Error("AI không trả về kết quả nào. Hãy thử lại hoặc dùng một model khác.");
        }
        
        const responseText = candidates[0].content.parts[0].text;
        
        let parsedResult;
        try {
            parsedResult = JSON.parse(responseText);
        } catch (e) {
            console.error("JSON Parsing failed. Raw text was:", responseText);
            throw new Error("Dữ liệu trả về từ AI không đúng cấu trúc JSON chuẩn. Vui lòng tạo lại.");
        }
        
        if (!parsedResult.questions || parsedResult.questions.length === 0) {
            throw new Error("Không thể trích xuất được câu hỏi trắc nghiệm nào từ nội dung tài liệu này. File PDF của bạn có chứa câu hỏi trắc nghiệm, đúng/sai hoặc câu hỏi điền đáp án ngắn không?");
        }
        
        return parsedResult;
        
    } catch (e) {
        throw new Error(e.message || "Mạng lỗi hoặc API Key của bạn không hợp lệ.");
    }
}

// --- QUIZ VIEW ENGINE ---
function initQuizView() {
    DOM.activeQuizTitle.textContent = state.activeExam.title || "Bài thi trắc nghiệm AI";
    DOM.totalQuestionsIndicator.textContent = state.activeExam.questions.length;
    
    // Generate Navigation Grid
    DOM.questionNavGrid.innerHTML = '';
    state.activeExam.questions.forEach((_, idx) => {
        const btn = document.createElement('button');
        btn.className = 'question-nav-btn';
        btn.textContent = idx + 1;
        btn.id = `nav-btn-${idx}`;
        btn.addEventListener('click', () => jumpToQuestion(idx));
        DOM.questionNavGrid.appendChild(btn);
    });
    
    renderActiveQuestion();
}

function renderActiveQuestion() {
    const idx = state.currentQuestionIndex;
    const question = state.activeExam.questions[idx];
    
    // Update active question elements
    DOM.currentQuestionIndicator.textContent = idx + 1;
    DOM.cardQuestionNum.textContent = idx + 1;
    
    // Render question text supporting markdown tables
    DOM.cardQuestionText.innerHTML = formatQuestionText(question.questionText);
    
    // Update flagging status
    if (state.flaggedQuestions[idx]) {
        DOM.flagQuestionBtn.classList.add('flagged');
        DOM.flagQuestionBtn.querySelector('span').textContent = "Đã đánh dấu";
    } else {
        DOM.flagQuestionBtn.classList.remove('flagged');
        DOM.flagQuestionBtn.querySelector('span').textContent = "Đánh dấu";
    }
    
    // Options Container rendering based on Question Type
    DOM.cardOptionsContainer.innerHTML = '';
    DOM.cardOptionsContainer.className = 'options-container'; // reset classes
    
    if (question.type === 'multiple-choice' || question.type === 'true-false' || question.type === 'multiple-response') {
        if (question.type === 'multiple-response') {
            DOM.cardOptionsContainer.classList.add('multiple-response');
        }
        
        question.options.forEach((opt, oIdx) => {
            const letter = String.fromCharCode(65 + oIdx); // A, B, C, D...
            const btn = document.createElement('button');
            btn.className = 'option-btn';
            
            // Check selection state
            const isSelected = question.type === 'multiple-response' ? 
                (Array.isArray(state.userAnswers[idx]) && state.userAnswers[idx].includes(oIdx)) :
                (state.userAnswers[idx] === oIdx);
                
            if (isSelected) {
                btn.classList.add('selected');
            }
            
            btn.innerHTML = `
                <span class="option-letter">${letter}</span>
                <span class="option-content">${opt}</span>
            `;
            
            btn.addEventListener('click', () => selectOption(oIdx));
            DOM.cardOptionsContainer.appendChild(btn);
        });
    } else if (question.type === 'short-answer') {
        // Render large text input
        const ta = document.createElement('textarea');
        ta.className = 'short-answer-input';
        ta.placeholder = 'Nhập đáp án của bạn tại đây...';
        ta.value = state.userAnswers[idx] || '';
        ta.addEventListener('input', (e) => {
            state.userAnswers[idx] = e.target.value;
            updateActiveQuestionNavStatus();
        });
        
        DOM.cardOptionsContainer.appendChild(ta);
    }
    
    // Update navigation button states
    DOM.quizPrevBtn.disabled = idx === 0;
    DOM.quizNextBtn.disabled = idx === state.activeExam.questions.length - 1;
    
    // Update Navigator Grid classes
    const btns = DOM.questionNavGrid.querySelectorAll('.question-nav-btn');
    btns.forEach((btn, bIdx) => {
        btn.classList.remove('current');
        
        // Add classes depending on state
        const answered = isQuestionAnswered(bIdx);
        if (answered) {
            btn.classList.add('completed');
        } else {
            btn.classList.remove('completed');
        }
        
        if (state.flaggedQuestions[bIdx]) {
            btn.classList.add('flagged');
        } else {
            btn.classList.remove('flagged');
        }
        
        if (bIdx === idx) {
            btn.classList.add('current');
        }
    });
    
    // Update progress bar
    let answeredCount = 0;
    for (let i = 0; i < state.activeExam.questions.length; i++) {
        if (isQuestionAnswered(i)) answeredCount++;
    }
    const progressPercent = (answeredCount / state.activeExam.questions.length) * 100;
    DOM.quizProgressBarFill.style.width = `${progressPercent}%`;
}

function selectOption(optionIndex) {
    const qIdx = state.currentQuestionIndex;
    const question = state.activeExam.questions[qIdx];
    
    if (question.type === 'multiple-response') {
        // Toggle selection
        if (!Array.isArray(state.userAnswers[qIdx])) {
            state.userAnswers[qIdx] = [];
        }
        
        const ansIndex = state.userAnswers[qIdx].indexOf(optionIndex);
        if (ansIndex > -1) {
            state.userAnswers[qIdx].splice(ansIndex, 1);
        } else {
            state.userAnswers[qIdx].push(optionIndex);
        }
    } else {
        // Single selection
        state.userAnswers[qIdx] = optionIndex;
    }
    
    // Refresh question card
    renderActiveQuestion();
}

function isQuestionAnswered(idx) {
    const q = state.activeExam.questions[idx];
    const ans = state.userAnswers[idx];
    if (!q) return false;
    
    if (q.type === 'multiple-response') {
        return Array.isArray(ans) && ans.length > 0;
    }
    if (q.type === 'short-answer') {
        return typeof ans === 'string' && ans.trim() !== '';
    }
    return ans !== null;
}

function updateActiveQuestionNavStatus() {
    const idx = state.currentQuestionIndex;
    const btn = document.getElementById(`nav-btn-${idx}`);
    if (!btn) return;
    
    const answered = isQuestionAnswered(idx);
    if (answered) {
        btn.classList.add('completed');
    } else {
        btn.classList.remove('completed');
    }
    
    // Update progress bar
    let answeredCount = 0;
    for (let i = 0; i < state.activeExam.questions.length; i++) {
        if (isQuestionAnswered(i)) answeredCount++;
    }
    const progressPercent = (answeredCount / state.activeExam.questions.length) * 100;
    DOM.quizProgressBarFill.style.width = `${progressPercent}%`;
}

function toggleFlagActiveQuestion() {
    const qIdx = state.currentQuestionIndex;
    state.flaggedQuestions[qIdx] = !state.flaggedQuestions[qIdx];
    
    renderActiveQuestion();
}

function jumpToQuestion(index) {
    if (index >= 0 && index < state.activeExam.questions.length) {
        state.currentQuestionIndex = index;
        renderActiveQuestion();
    }
}

function startQuizTimer() {
    updateTimerUI();
    state.timerInterval = setInterval(() => {
        state.timeLeft--;
        state.timeTaken++;
        
        updateTimerUI();
        
        if (state.timeLeft <= 0) {
            clearInterval(state.timerInterval);
            showToast("Hết thời gian làm bài! Hệ thống đang tự động nộp bài.", "error");
            submitExam(true); // Forced submission
        }
    }, 1000);
}

// Timer layout update
function updateTimerUI() {
    const mins = Math.floor(state.timeLeft / 60);
    const secs = state.timeLeft % 60;
    const display = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    
    DOM.quizTimer.textContent = display;
    
    // Warn under 2 mins
    if (state.timeLeft < 120) {
        DOM.quizTimer.parentElement.classList.add('warning');
    } else {
        DOM.quizTimer.parentElement.classList.remove('warning');
    }
}

function submitExam(forced = false) {
    if (!forced) {
        let unansweredCount = 0;
        for (let i = 0; i < state.activeExam.questions.length; i++) {
            if (!isQuestionAnswered(i)) unansweredCount++;
        }
        
        let desc = "Bạn có muốn nộp bài thi ngay bây giờ?";
        if (unansweredCount > 0) {
            desc = `Bạn vẫn còn ${unansweredCount} câu chưa trả lời. Bạn có chắc chắn muốn nộp bài?`;
        }
        
        showConfirmDialog("Xác nhận nộp bài", desc, () => {
            clearInterval(state.timerInterval);
            hideConfirmDialog();
            calculateResults();
        });
    } else {
        calculateResults();
    }
}

// --- RESULTS CALCULATION & SHOW ---
function calculateResults() {
    const questions = state.activeExam.questions;
    let correctCount = 0;
    
    // Compile review nodes
    DOM.resultsReviewList.innerHTML = '';
    
    questions.forEach((q, idx) => {
        const userAns = state.userAnswers[idx];
        let isCorrect = false;
        
        // Grade according to question type
        if (q.type === 'multiple-choice' || q.type === 'true-false') {
            isCorrect = userAns !== null && q.correctAnswerIndices.includes(userAns);
        } else if (q.type === 'multiple-response') {
            const correctAns = q.correctAnswerIndices || [];
            isCorrect = Array.isArray(userAns) && 
                        userAns.length === correctAns.length && 
                        userAns.every(val => correctAns.includes(val)) && 
                        correctAns.every(val => userAns.includes(val));
        } else if (q.type === 'short-answer') {
            isCorrect = typeof userAns === 'string' && 
                        typeof q.correctAnswerText === 'string' &&
                        userAns.trim().toLowerCase() === q.correctAnswerText.trim().toLowerCase();
        }
        
        if (isCorrect) correctCount++;
        
        // Build review card
        const card = document.createElement('div');
        card.className = 'review-item-card';
        
        const answered = isQuestionAnswered(idx);
        let statusBadge = '';
        if (!answered) {
            statusBadge = '<span class="review-status-badge skipped">Chưa làm</span>';
        } else if (isCorrect) {
            statusBadge = '<span class="review-status-badge correct"><i data-lucide="check"></i> Đúng</span>';
        } else {
            statusBadge = '<span class="review-status-badge wrong"><i data-lucide="x"></i> Sai</span>';
        }
        
        // Render option lists or text blocks based on type
        let optionsHtml = '';
        if (q.type === 'multiple-choice' || q.type === 'true-false' || q.type === 'multiple-response') {
            optionsHtml = `
                <ul class="review-options-list">
                    ${q.options.map((opt, oIdx) => {
                        const letter = String.fromCharCode(65 + oIdx);
                        let optClass = 'review-option';
                        const isCorrectOpt = q.correctAnswerIndices.includes(oIdx);
                        const isUserSelected = q.type === 'multiple-response' ? 
                            (Array.isArray(userAns) && userAns.includes(oIdx)) : (userAns === oIdx);
                        
                        if (isCorrectOpt) {
                            optClass += ' correct';
                        } else if (isUserSelected && !isCorrectOpt) {
                            optClass += ' user-selected-wrong';
                        }
                        
                        return `
                            <li class="${optClass}">
                                <span class="review-option-letter" style="${q.type === 'multiple-response' ? 'border-radius: var(--radius-sm);' : ''}">${letter}</span>
                                <span class="review-option-content">${opt}</span>
                            </li>
                        `;
                    }).join('')}
                </ul>
            `;
        } else if (q.type === 'short-answer') {
            optionsHtml = `
                <div style="margin: 16px 0; padding: 16px 20px; border-radius: var(--radius-md); border: 1px solid var(--glass-border); background-color: var(--bg-primary);">
                    <div style="margin-bottom: 8px;">
                        <span style="font-weight: 500; font-size: 13.5px; color: var(--text-secondary);">Câu trả lời của bạn:</span>
                        <span style="font-weight: 600; margin-left: 8px; color: ${isCorrect ? 'var(--success)' : 'var(--danger)'};">${escapeHTML(userAns) || '<i>(Bỏ trống)</i>'}</span>
                    </div>
                    <div>
                        <span style="font-weight: 500; font-size: 13.5px; color: var(--text-secondary);">Đáp án chính xác:</span>
                        <span style="font-weight: 600; margin-left: 8px; color: var(--success);">${escapeHTML(q.correctAnswerText)}</span>
                    </div>
                </div>
            `;
        }
        
        card.innerHTML = `
            <div class="review-item-header">
                <div class="review-item-title">
                    <span>Câu ${idx + 1} (${getVietnameseQuestionType(q.type)})</span>
                    ${statusBadge}
                </div>
                <div class="review-item-toggle">
                    <i data-lucide="chevron-down"></i>
                </div>
            </div>
            <div class="review-item-body">
                <div class="review-question-text">${formatQuestionText(q.questionText)}</div>
                ${optionsHtml}
                <div class="explanation-box">
                    <strong>Giải thích chi tiết:</strong>
                    <p>${q.explanation || 'Không có lời giải thích nào.'}</p>
                </div>
            </div>
        `;
        
        // Accordion click
        card.querySelector('.review-item-header').addEventListener('click', () => {
            card.classList.toggle('open');
        });
        
        DOM.resultsReviewList.appendChild(card);
    });
    
    // Save state values
    const totalCount = questions.length;
    const percent = Math.round((correctCount / totalCount) * 100);
    
    // Render text metrics
    DOM.resultsExamTitle.textContent = state.activeExam.title;
    DOM.resultsScoreNumber.textContent = `${correctCount}/${totalCount}`;
    DOM.resultsStatPercent.textContent = `${percent}%`;
    DOM.resultsStatCorrect.textContent = correctCount;
    
    let wrongCount = 0;
    for (let i = 0; i < totalCount; i++) {
        const userAns = state.userAnswers[i];
        const q = questions[i];
        let isCorrect = false;
        
        if (q.type === 'multiple-choice' || q.type === 'true-false') {
            isCorrect = userAns !== null && q.correctAnswerIndices.includes(userAns);
        } else if (q.type === 'multiple-response') {
            const correctAns = q.correctAnswerIndices || [];
            isCorrect = Array.isArray(userAns) && 
                        userAns.length === correctAns.length && 
                        userAns.every(val => correctAns.includes(val)) && 
                        correctAns.every(val => userAns.includes(val));
        } else if (q.type === 'short-answer') {
            isCorrect = typeof userAns === 'string' && 
                        typeof q.correctAnswerText === 'string' &&
                        userAns.trim().toLowerCase() === q.correctAnswerText.trim().toLowerCase();
        }
        
        if (isQuestionAnswered(i) && !isCorrect) wrongCount++;
    }
    DOM.resultsStatWrong.textContent = wrongCount;
    DOM.resultsStatTime.textContent = formatTime(state.timeTaken);
    
    // Animate score ring SVG
    const dashLength = 502; // Circ = 2 * PI * r = 2 * 3.14159 * 80 ≈ 502.6
    const offset = dashLength - (correctCount / totalCount) * dashLength;
    DOM.resultsScoreCircle.style.strokeDashoffset = offset;
    
    // Save to local history
    saveExamToHistory(correctCount, totalCount);
    
    // Trigger icons render in results review list
    lucide.createIcons();
    
    switchView('results');
}

function getVietnameseQuestionType(type) {
    switch (type) {
        case 'multiple-choice': return 'Trắc nghiệm';
        case 'multiple-response': return 'Nhiều đáp án';
        case 'true-false': return 'Đúng / Sai';
        case 'short-answer': return 'Trả lời ngắn';
        default: return 'Khác';
    }
}

function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

// --- HISTORY SAVE & RESTORE ---
function saveExamToHistory(score, total) {
    const historyItem = {
        id: Date.now().toString(),
        title: state.activeExam.title,
        fileName: state.activeExam.fileName || 'PDF Document',
        date: new Date().toLocaleDateString('vi-VN', {
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit'
        }),
        score: score,
        totalQuestions: total,
        timeTaken: state.timeTaken,
        timeLimit: Math.round(state.totalDuration / 60),
        examData: state.activeExam, // Save full exam questions to retake later!
        userAnswers: JSON.parse(JSON.stringify(state.userAnswers)) // Deep clone user answers!
    };
    
    state.examHistory.unshift(historyItem); // Add to beginning
    localStorage.setItem('ai_quiz_history', JSON.stringify(state.examHistory));
    
    renderHistory();
}

function renderHistory() {
    if (state.examHistory.length === 0) {
        DOM.historyEmptyState.classList.remove('hidden');
        DOM.historyListWrapper.classList.add('hidden');
        return;
    }
    
    DOM.historyEmptyState.classList.add('hidden');
    DOM.historyListWrapper.classList.remove('hidden');
    
    DOM.historyItemsGrid.innerHTML = '';
    
    state.examHistory.forEach(item => {
        const card = document.createElement('div');
        card.className = 'history-card card glass';
        
        const pct = Math.round((item.score / item.totalQuestions) * 100);
        let scoreClass = 'history-score-val';
        if (pct < 50) scoreClass += ' low';
        else if (pct < 80) scoreClass += ' medium';
        
        card.innerHTML = `
            <div class="history-card-header">
                <div>
                    <h4 class="history-card-title" title="${item.title}">${item.title}</h4>
                    <span class="history-card-date">${item.date}</span>
                </div>
                <button class="btn-clear-file delete-history-btn" title="Xóa lịch sử đề">
                    <i data-lucide="trash-2"></i>
                </button>
            </div>
            <div class="history-card-body">
                <div class="history-score-display">
                    <span class="${scoreClass}">${item.score}</span>
                    <span class="history-score-max">/${item.totalQuestions}</span>
                </div>
                <div class="history-meta-list">
                    <div class="history-meta-item">
                        <i data-lucide="file" style="width:12px;height:12px;"></i>
                        <span class="text-muted" style="max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${item.fileName}">${item.fileName}</span>
                    </div>
                    <div class="history-meta-item">
                        <i data-lucide="clock" style="width:12px;height:12px;"></i>
                        <span>Thời gian: ${formatTime(item.timeTaken)}</span>
                    </div>
                </div>
            </div>
            <div class="history-card-actions">
                <button class="btn btn-secondary btn-review" id="btn-review-${item.id}">Xem kết quả</button>
                <button class="btn btn-primary btn-retake" id="btn-retake-${item.id}">Thi lại</button>
            </div>
        `;
        
        // Listeners for history actions
        card.querySelector('.delete-history-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            showConfirmDialog(
                "Xác nhận xóa đề",
                `Bạn có chắc muốn xóa lịch sử đề "${item.title}"?`,
                () => {
                    deleteHistoryItem(item.id);
                    hideConfirmDialog();
                }
            );
        });
        
        card.querySelector(`#btn-review-${item.id}`).addEventListener('click', () => {
            reviewHistoryItem(item);
        });
        
        card.querySelector(`#btn-retake-${item.id}`).addEventListener('click', () => {
            retakeHistoryItem(item);
        });
        
        DOM.historyItemsGrid.appendChild(card);
    });
    
    lucide.createIcons();
}

function deleteHistoryItem(id) {
    state.examHistory = state.examHistory.filter(item => item.id !== id);
    localStorage.setItem('ai_quiz_history', JSON.stringify(state.examHistory));
    renderHistory();
    showToast("Đã xóa lịch sử đề thi.");
}

function clearAllHistory() {
    showConfirmDialog(
        "Xóa toàn bộ lịch sử",
        "Hành động này sẽ xóa vĩnh viễn toàn bộ các đề thi đã lưu và kết quả làm bài của bạn trên trình duyệt này.",
        () => {
            state.examHistory = [];
            localStorage.removeItem('ai_quiz_history');
            renderHistory();
            hideConfirmDialog();
            showToast("Đã xóa toàn bộ lịch sử đề thi.");
        }
    );
}

function reviewHistoryItem(item) {
    // Populate active exam to simulate result page
    state.activeExam = normalizeExam(item.examData);
    state.userAnswers = JSON.parse(JSON.stringify(item.userAnswers));
    state.timeTaken = item.timeTaken;
    state.totalDuration = item.timeLimit * 60;
    
    // Call calculation which draws the detailed result panel
    calculateResults();
    
    // Quick overwrite: we shouldn't save a review action as a new history item!
    // Since calculateResults adds the item again, let's remove the duplicated first item in history
    state.examHistory.shift();
    localStorage.setItem('ai_quiz_history', JSON.stringify(state.examHistory));
    renderHistory();
}

function retakeHistoryItem(item) {
    // Deep clone to avoid modifying the saved history item
    state.activeExam = JSON.parse(JSON.stringify(item.examData));
    state.activeExam = normalizeExam(state.activeExam);
    state.activeExam.questions = shuffleArray(state.activeExam.questions);
    
    state.userAnswers = state.activeExam.questions.map(q => {
        if (q.type === 'multiple-response') return [];
        if (q.type === 'short-answer') return '';
        return null;
    });
    state.flaggedQuestions = new Array(state.activeExam.questions.length).fill(false);
    state.currentQuestionIndex = 0;
    state.totalDuration = item.timeLimit * 60;
    state.timeLeft = state.totalDuration;
    state.timeTaken = 0;

    initQuizView();
    switchView('quiz');
    startQuizTimer();
}

// Export exam to JSON file
function exportExamToJSON() {
    if (!state.activeExam) return;
    
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state.activeExam, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href",     dataStr);
    downloadAnchor.setAttribute("download", `${state.activeExam.title.replace(/\s+/g, '_')}_exam.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    
    showToast("Đã xuất file JSON thành công!");
}

// --- EVENT LISTENERS REGISTER ---
function registerEventListeners() {
    // Nav links
    DOM.navDashboard.addEventListener('click', () => switchView('dashboard'));
    DOM.navHistory.addEventListener('click', () => switchView('history'));
    DOM.emptyHistoryBtnGotoCreate.addEventListener('click', () => switchView('dashboard'));
    
    DOM.navSettingsBtn.addEventListener('click', () => {
        loadSettingsIntoInputs();
        DOM.settingsModal.classList.remove('hidden');
    });
    DOM.quickSettingsBtn.addEventListener('click', () => {
        loadSettingsIntoInputs();
        DOM.settingsModal.classList.remove('hidden');
    });
    DOM.closeSettingsBtn.addEventListener('click', () => {
        DOM.settingsModal.classList.add('hidden');
    });
    
    // Theme toggle
    DOM.themeToggleBtn.addEventListener('click', toggleTheme);
    
    // Mobile sidebar toggle
    DOM.mobileSidebarToggle.addEventListener('click', () => {
        DOM.sidebar.classList.toggle('open');
    });
    
    // Drag & drop
    DOM.pdfDragZone.addEventListener('dragover', handleDragOver);
    DOM.pdfDragZone.addEventListener('dragleave', handleDragLeave);
    DOM.pdfDragZone.addEventListener('drop', handleDrop);
    DOM.pdfDragZone.addEventListener('click', () => DOM.pdfFileInput.click());
    DOM.pdfFileInput.addEventListener('change', handleFileSelect);
    DOM.clearFileBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        clearUploadedFile();
    });
    
    // Settings actions
    DOM.settingsForm.addEventListener('submit', saveSettings);
    DOM.settingsResetPrompt.addEventListener('click', resetDefaultPrompt);
    
    DOM.toggleKeyVisibility.addEventListener('click', () => {
        const isPassword = DOM.settingsApiKey.type === 'password';
        DOM.settingsApiKey.type = isPassword ? 'text' : 'password';
        
        if (isPassword) {
            DOM.eyeIcon.classList.add('hidden');
            DOM.eyeOffIcon.classList.remove('hidden');
        } else {
            DOM.eyeIcon.classList.remove('hidden');
            DOM.eyeOffIcon.classList.add('hidden');
        }
    });
    
    // Start Exam button
    DOM.generateExamBtn.addEventListener('click', startExamGeneration);
    
    // Quiz controls
    DOM.flagQuestionBtn.addEventListener('click', toggleFlagActiveQuestion);
    DOM.quizPrevBtn.addEventListener('click', () => jumpToQuestion(state.currentQuestionIndex - 1));
    DOM.quizNextBtn.addEventListener('click', () => jumpToQuestion(state.currentQuestionIndex + 1));
    DOM.submitQuizBtn.addEventListener('click', () => submitExam(false));
    DOM.exitQuizBtn.addEventListener('click', () => {
        showConfirmDialog(
            "Thoát bài thi",
            "Bạn có chắc muốn thoát bài thi hiện tại? Mọi kết quả đang làm sẽ không được lưu lại.",
            () => {
                hideConfirmDialog();
                switchView('dashboard');
            }
        );
    });
    
    // Results controls
    DOM.btnRetakeExam.addEventListener('click', () => {
        // Restart the active exam and shuffle questions again
        state.activeExam.questions = shuffleArray(state.activeExam.questions);
        state.userAnswers = state.activeExam.questions.map(q => {
            if (q.type === 'multiple-response') return [];
            if (q.type === 'short-answer') return '';
            return null;
        });
        state.flaggedQuestions = new Array(state.activeExam.questions.length).fill(false);
        state.currentQuestionIndex = 0;
        state.timeLeft = state.totalDuration;
        state.timeTaken = 0;

        initQuizView();
        switchView('quiz');
        startQuizTimer();
    });
    DOM.btnResultsToDashboard.addEventListener('click', () => {
        clearUploadedFile();
        switchView('dashboard');
    });
    DOM.btnExportExam.addEventListener('click', exportExamToJSON);
    
    // History controls
    DOM.btnClearAllHistory.addEventListener('click', clearAllHistory);
    
    // Confirm Dialog actions
    DOM.confirmBtnCancel.addEventListener('click', hideConfirmDialog);
    DOM.confirmBtnOk.addEventListener('click', () => {
        if (typeof state.confirmCallback === 'function') {
            state.confirmCallback();
        }
    });
}

// Global window listener to close modal on background click
window.addEventListener('click', (e) => {
    if (e.target === DOM.settingsModal) {
        DOM.settingsModal.classList.add('hidden');
    }
    if (e.target === DOM.confirmModal) {
        hideConfirmDialog();
    }
});

// Markdown table text formatter
function formatQuestionText(text) {
    if (!text) return '';
    
    const lines = text.split('\n');
    let inTable = false;
    let htmlResult = [];
    let tableLines = [];
    
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        
        if (line.startsWith('|') && line.endsWith('|')) {
            if (!inTable) {
                inTable = true;
                tableLines = [];
            }
            tableLines.push(line);
        } else {
            if (inTable) {
                htmlResult.push(parseMarkdownTable(tableLines));
                inTable = false;
                tableLines = [];
            }
            
            // Format normal text line
            let formattedLine = escapeHTML(line)
                .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
                .replace(/\*(.*?)\*/g, '<em>$1</em>')
                .replace(/`(.*?)`/g, '<code>$1</code>');
            
            htmlResult.push(formattedLine + (line === '' ? '<br>' : ''));
        }
    }
    
    if (inTable) {
        htmlResult.push(parseMarkdownTable(tableLines));
    }
    
    return htmlResult.join('<br>');
}

function parseMarkdownTable(lines) {
    if (lines.length < 2) return lines.join('\n');
    
    let html = ['<div class="table-responsive"><table class="quiz-table">'];
    
    // Parse headers
    const headerCols = lines[0].split('|').map(c => c.trim()).filter((c, idx, arr) => idx > 0 && idx < arr.length - 1);
    
    // Check for delimiter line
    const isSeparator = lines[1].includes('-') && lines[1].startsWith('|');
    
    let startRow = 1;
    if (isSeparator) {
        html.push('<thead><tr>');
        headerCols.forEach(col => {
            html.push(`<th>${escapeHTML(col)}</th>`);
        });
        html.push('</tr></thead>');
        startRow = 2;
    }
    
    html.push('<tbody>');
    for (let i = startRow; i < lines.length; i++) {
        const rowCols = lines[i].split('|').map(c => c.trim()).filter((c, idx, arr) => idx > 0 && idx < arr.length - 1);
        if (rowCols.length === 0) continue;
        html.push('<tr>');
        rowCols.forEach(col => {
            html.push(`<td>${escapeHTML(col)}</td>`);
        });
        html.push('</tr>');
    }
    html.push('</tbody></table></div>');
    
    return html.join('');
}

// Normalize exam question types to match the expected format
function normalizeExam(exam) {
    if (!exam) return exam;
    if (Array.isArray(exam.questions)) {
        exam.questions.forEach(q => {
            if (q.type) {
                let normType = q.type.toLowerCase().replace(/_/g, '-').trim();
                if (normType === 'multiplechoice' || normType === 'single-choice' || normType === 'choice' || normType === 'multiple-choice') {
                    q.type = 'multiple-choice';
                } else if (normType === 'multipleresponse' || normType === 'multiple-response') {
                    q.type = 'multiple-response';
                } else if (normType === 'truefalse' || normType === 'true-false') {
                    q.type = 'true-false';
                } else if (normType === 'shortanswer' || normType === 'short-answer') {
                    q.type = 'short-answer';
                }
            } else {
                if (Array.isArray(q.options) && q.options.length > 0) {
                    q.type = 'multiple-choice';
                } else {
                    q.type = 'short-answer';
                }
            }
            
            // Clean question prefix (e.g. "Câu 1: ", "Question 5. ", "3) ")
            if (q.questionText) {
                const qNumRegex = /^(Câu|Question)\s*\d+[\s.:-]*|^\d+[\s.:)\/\\-]+\s*(?=[A-ZÀ-Ỹa-zà-ỹ])/u;
                q.questionText = q.questionText.replace(qNumRegex, '').trim();
            }
            
            if (!Array.isArray(q.options)) {
                q.options = [];
            }
            if (!Array.isArray(q.correctAnswerIndices)) {
                q.correctAnswerIndices = [];
            }
        });
    }
    return exam;
}

// Shuffle array in place using Fisher-Yates algorithm
function shuffleArray(array) {
    if (!Array.isArray(array)) return array;
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}

function escapeHTML(str) {
    if (typeof str !== 'string') return '';
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

// Run Init
document.addEventListener('DOMContentLoaded', init);
window.onload = function() {
    // Trigger initialization again if DOMContentLoaded was missed
    if (!state.apiKey && localStorage.getItem('gemini_api_key')) {
        state.apiKey = localStorage.getItem('gemini_api_key');
        updateApiStatusIndicator();
    }
};
