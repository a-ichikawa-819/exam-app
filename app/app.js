const DATA_URL = "data/questions.csv";
const APP_VERSION = "1.1.2";
const DATA_VERSION = 2;
const SETS_KEY = "csv-exam-question-sets-v2";
const ATTEMPTS_KEY = "csv-exam-attempts-v2";
const ACTIVE_KEY = "csv-exam-active-set-v2";
const EXPORT_REMINDER_KEY = "csv-exam-export-reminder-v1";
const PAUSED_EXAM_KEY = "csv-exam-paused-v1";
const VALID_FLAGS = ["circle", "triangle", "cross"];
const NO_FLAG_FILTER = "none";

const state = {
  sets: [],
  attempts: [],
  activeSetId: "",
  activeEditQuestionId: "",
  editingExamQuestionId: "",
  needsExportReminder: false,
  pausedExam: null,
  view: "dashboard",
  exam: null,
};

const $ = (selector) => document.querySelector(selector);

const appTitle = $("#appTitle");
const dashboardButton = $("#dashboardButton");
const dashboardView = $("#dashboardView");
const examView = $("#examView");
const editorView = $("#editorView");
const historyView = $("#historyView");
const setCount = $("#setCount");
const questionTotal = $("#questionTotal");
const averageScore = $("#averageScore");
const setSelect = $("#setSelect");
const activeSetMeta = $("#activeSetMeta");
const setNameInput = $("#setNameInput");
const renameSetButton = $("#renameSetButton");
const createSetButton = $("#createSetButton");
const examModeSelect = $("#examModeSelect");
const targetFlagInputs = Array.from(document.querySelectorAll("input[name='targetFlag']"));
const shuffleChoicesOption = $("#shuffleChoicesOption");
const shuffleQuestionsOption = $("#shuffleQuestionsOption");
const questionLimitInput = $("#questionLimitInput");
const questionLimitHint = $("#questionLimitHint");
const questionLimitError = $("#questionLimitError");
const startExamButton = $("#startExamButton");
const openEditButton = $("#openEditButton");
const openHistoryButton = $("#openHistoryButton");
const exportDataButton = $("#exportDataButton");
const exportActiveSetButton = $("#exportActiveSetButton");
const importDataButton = $("#importDataButton");
const importDataInput = $("#importDataInput");
const questionCounter = $("#questionCounter");
const answeredCounter = $("#answeredCounter");
const progressFill = $("#progressFill");
const questionNav = $("#questionNav");
const examCard = $("#examCard");
const prevButton = $("#prevButton");
const nextButton = $("#nextButton");
const gradeButton = $("#gradeButton");
const pauseButton = $("#pauseButton");
const summaryPanel = $("#summaryPanel");
const resultTitle = $("#resultTitle");
const resultDetail = $("#resultDetail");
const reviewButton = $("#reviewButton");
const finishButton = $("#finishButton");
const editorList = $("#editorList");
const editorForm = $("#editorForm");
const addQuestionButton = $("#addQuestionButton");
const editQuestionText = $("#editQuestionText");
const choiceEditor = $("#choiceEditor");
const editExplanation = $("#editExplanation");
const deleteQuestionButton = $("#deleteQuestionButton");
const historyList = $("#historyList");
const clearHistoryButton = $("#clearHistoryButton");

function parseCsv(text) {
  const rows = [];
  let field = "";
  let row = [];
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];

    if (quoted) {
      if (char === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }

  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }

  const headers = rows.shift().map((header) => header.replace(/^\uFEFF/, ""));
  return rows
    .filter((cells) => cells.some(Boolean))
    .map((cells) => Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ""])));
}

function groupQuestions(rows) {
  const map = new Map();
  rows.forEach((row) => {
    if (!map.has(row.question_id)) {
      map.set(row.question_id, {
        id: row.question_id,
        text: row.question_text,
        explanation: "",
        flags: [],
        choices: [],
      });
    }

    const question = map.get(row.question_id);
    const isCorrect = row.is_correct.toLowerCase() === "true";
    if (isCorrect && row.explanation) {
      question.explanation = row.explanation;
    }

    question.choices.push({
      id: row.choice_id,
      text: row.choice_text,
      isCorrect,
    });
  });
  return Array.from(map.values());
}

function activeSet() {
  return state.sets.find((set) => set.id === state.activeSetId) || state.sets[0];
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function shuffleItems(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function normalizeQuestionFlagValue(question) {
  const flags = Array.isArray(question.flags)
    ? question.flags
    : VALID_FLAGS.includes(question.flag)
      ? [question.flag]
      : [];
  return [...new Set(flags.filter((flag) => VALID_FLAGS.includes(flag)))];
}

function normalizeQuestionsFlags(questions) {
  let changed = false;
  questions.forEach((question) => {
    if (!question || typeof question !== "object") return;
    const flags = normalizeQuestionFlagValue(question);
    if (Object.hasOwn(question, "flag") || !Array.isArray(question.flags) ||
        question.flags.length !== flags.length || flags.some((flag, index) => flag !== question.flags[index])) {
      question.flags = flags;
      delete question.flag;
      changed = true;
    }
  });
  return changed;
}

function countFlagConflicts(questions = []) {
  return questions.filter((question) => Array.isArray(question.flags) && Object.hasOwn(question, "flag") &&
    (normalizeQuestionFlagValue(question)[0] || null) !== (VALID_FLAGS.includes(question.flag) ? question.flag : null),
  ).length;
}

function normalizeQuestionSetsFlags(sets) {
  sets.forEach((set) => {
    normalizeQuestionsFlags(set.questions || []);
  });
}

function normalizeAttemptQuestionFlags(attempts) {
  let changed = false;
  attempts.forEach((attempt) => {
    if (Array.isArray(attempt.questions) && normalizeQuestionsFlags(attempt.questions)) changed = true;
  });
  return changed;
}

function saveSets() {
  normalizeQuestionSetsFlags(state.sets);
  localStorage.setItem(SETS_KEY, JSON.stringify(state.sets));
  localStorage.setItem(ACTIVE_KEY, state.activeSetId);
}

function saveAttempts() {
  normalizeAttemptQuestionFlags(state.attempts);
  localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(state.attempts));
}

function saveExportReminder() {
  localStorage.setItem(EXPORT_REMINDER_KEY, state.needsExportReminder ? "true" : "false");
}

function savePausedExam() {
  if (state.pausedExam) {
    if (state.pausedExam.exam?.questions) normalizeQuestionsFlags(state.pausedExam.exam.questions);
    localStorage.setItem(PAUSED_EXAM_KEY, JSON.stringify(state.pausedExam));
  } else {
    localStorage.removeItem(PAUSED_EXAM_KEY);
  }
}

function loadLocalState() {
  try {
    state.sets = JSON.parse(localStorage.getItem(SETS_KEY)) || [];
    state.attempts = JSON.parse(localStorage.getItem(ATTEMPTS_KEY)) || [];
    state.activeSetId = localStorage.getItem(ACTIVE_KEY) || "";
    state.needsExportReminder = localStorage.getItem(EXPORT_REMINDER_KEY) === "true";
    state.pausedExam = JSON.parse(localStorage.getItem(PAUSED_EXAM_KEY)) || null;
  } catch {
    state.sets = [];
    state.attempts = [];
    state.activeSetId = "";
    state.needsExportReminder = false;
    state.pausedExam = null;
  }
}

function createDefaultSet(questions) {
  return {
    id: "ai-basic",
    title: "サンプル問題",
    description: "公開用のサンプル問題集",
    questions,
    updatedAt: new Date().toISOString(),
  };
}

function createEmptyQuestionSet(title) {
  const now = Date.now();
  return {
    id: `set-${now}`,
    title,
    description: "ユーザ作成の問題集",
    questions: [],
    updatedAt: new Date().toISOString(),
  };
}

function showView(view) {
  state.view = view;
  dashboardView.classList.toggle("hidden", view !== "dashboard");
  examView.classList.toggle("hidden", view !== "exam");
  editorView.classList.toggle("hidden", view !== "editor");
  historyView.classList.toggle("hidden", view !== "history");
  dashboardButton.classList.toggle("hidden", view === "dashboard");
  render();
}

function answeredCount() {
  if (!state.exam) return 0;
  return state.exam.questions.filter((question) => hasCompleteAnswer(question, state.exam.answers)).length;
}

function gradedAnsweredCount() {
  if (!state.exam) return 0;
  return state.exam.questions.filter((question) => hasCompleteAnswer(question, state.exam.answers) && isQuestionGraded(question.id)).length;
}

function correctGradedAnsweredCount() {
  if (!state.exam) return 0;
  return state.exam.questions.filter(
    (question) => isQuestionGraded(question.id) && isCorrectAnswer(question, state.exam.answers),
  ).length;
}

function isQuestionGraded(questionId) {
  return Boolean(state.exam?.finished || (state.exam && Object.hasOwn(state.exam.gradedQuestions, questionId) && state.exam.gradedQuestions[questionId]));
}

function normalizeAnswer(value) {
  return [...new Set((Array.isArray(value) ? value : [value]).filter((id) => typeof id === "string" && id))];
}

function normalizeAnswers(answers) {
  return Object.assign(Object.create(null), Object.fromEntries(
    Object.entries(answers || {}).map(([id, value]) => [id, normalizeAnswer(value)]),
  ));
}

function answerIds(answers, questionId) {
  return Object.hasOwn(answers || {}, questionId) ? normalizeAnswer(answers[questionId]) : [];
}

function requiredAnswerCount(question) {
  return question.choices.filter((choice) => choice.isCorrect === true).length;
}

function hasCompleteAnswer(question, answers) {
  const ids = answerIds(answers, question.id);
  return ids.length > 0 && ids.length === requiredAnswerCount(question) &&
    ids.every((id) => question.choices.some((choice) => choice.id === id));
}

function isCorrectAnswer(question, answers) {
  if (!hasCompleteAnswer(question, answers)) return false;
  const selected = new Set(answerIds(answers, question.id));
  return question.choices.every((choice) => !choice.isCorrect || selected.has(choice.id));
}

function toggleChoice(question, ids, choiceId) {
  if (!question.choices.some((choice) => choice.id === choiceId)) return ids;
  const required = requiredAnswerCount(question);
  if (required === 1) return [choiceId];
  if (ids.includes(choiceId)) return ids.filter((id) => id !== choiceId);
  return ids.length < required ? [...ids, choiceId] : ids;
}

function selectedTargetFlags() {
  return targetFlagInputs.filter((input) => input.checked).map((input) => input.value);
}

function questionFlags(question) {
  return normalizeQuestionFlagValue(question);
}

function hasQuestionFlag(question, flag) {
  return questionFlags(question).includes(flag);
}

function questionMatchesTargetFlags(question, targetFlags) {
  const flags = questionFlags(question);
  return targetFlags.length === 0 ||
    targetFlags.some((target) => target === NO_FLAG_FILTER ? flags.length === 0 : flags.includes(target));
}

function scoreForExam() {
  if (!state.exam) return 0;
  return state.exam.questions.filter((question) => isCorrectAnswer(question, state.exam.answers)).length;
}

function validateQuestionLimit(raw, available) {
  const input = raw.trim();
  if (!input) return { limit: null };
  const limit = Number(input);
  if (!/^[0-9]+$/.test(input) || limit < 1) {
    return { error: `1以上の整数を入力してください（上限 ${available}問）。` };
  }
  if (!Number.isSafeInteger(limit) || limit > available) {
    return { error: `対象の問題数（${available}問）以下を入力してください。` };
  }
  return { limit };
}

function filterExamQuestions(questions, targetFlags) {
  return questions.filter((question) => questionMatchesTargetFlags(question, targetFlags));
}

function autofillQuestionLimit() {
  const targetFlags = selectedTargetFlags();
  questionLimitInput.value = targetFlags.length
    ? String(filterExamQuestions(activeSet()?.questions || [], targetFlags).length)
    : "";
  showQuestionLimitError();
}

function showQuestionLimitError(error = "") {
  questionLimitInput.setAttribute("aria-invalid", String(Boolean(error)));
  questionLimitError.textContent = error;
  questionLimitError.hidden = !error;
}

function startExam() {
  if (examModeSelect.value === "resume") {
    resumePausedExam();
    return;
  }

  const set = activeSet();
  if (!set?.questions.length) return;
  const targetFlags = selectedTargetFlags();
  const eligible = filterExamQuestions(set.questions, targetFlags);
  if (!eligible.length) return;
  const { limit, error } = validateQuestionLimit(questionLimitInput.value, eligible.length);
  showQuestionLimitError(error);
  if (error) {
    questionLimitInput.focus();
    return;
  }
  const options = {
    targetFlags,
    shuffleChoices: shuffleChoicesOption.checked,
    shuffleQuestions: shuffleQuestionsOption.checked,
    questionLimit: limit,
  };
  let questions = clone(eligible);
  if (options.shuffleQuestions) {
    questions = shuffleItems(questions);
  }
  if (options.questionLimit) {
    questions = questions.slice(0, options.questionLimit);
  }
  if (options.shuffleChoices) {
    questions = questions.map((question) => ({
      ...question,
      choices: shuffleItems(question.choices),
    }));
  }

  state.exam = {
    setId: set.id,
    setTitle: set.title,
    mode: examModeSelect.value,
    options,
    questions,
    currentIndex: 0,
    answers: Object.create(null),
    gradedQuestions: Object.create(null),
    finished: false,
    startedAt: new Date().toISOString(),
  };
  showView("exam");
}

function resumePausedExam() {
  if (!state.pausedExam?.exam) return;
  state.exam = clone(state.pausedExam.exam);
  state.exam.answers = normalizeAnswers(state.exam.answers);
  state.exam.gradedQuestions = Object.assign(Object.create(null), state.exam.gradedQuestions);
  normalizeQuestionsFlags(state.exam.questions);
  state.needsExportReminder = Boolean(state.pausedExam.needsExportReminder);
  state.editingExamQuestionId = "";
  showView("exam");
}

function renderDashboard() {
  const set = activeSet();
  appTitle.textContent = "試験アプリ";
  appTitle.title = `v${APP_VERSION}`;
  setCount.textContent = state.sets.length;
  questionTotal.textContent = state.sets.reduce((sum, item) => sum + item.questions.length, 0);
  const scores = state.attempts.map((attempt) => attempt.percent);
  averageScore.textContent = scores.length
    ? `${Math.round(scores.reduce((sum, item) => sum + item, 0) / scores.length)}%`
    : "-";

  setSelect.innerHTML = state.sets
    .map(
      (item) => `<option value="${escapeAttribute(item.id)}">${escapeHtml(item.title)} (${item.questions.length} 問)</option>`,
    )
    .join("");
  setSelect.value = state.activeSetId;
  setNameInput.value = set?.title || "";
  activeSetMeta.textContent = set
    ? `${set.description} / ${set.questions.length} 問 / 更新: ${formatDateTime(set.updatedAt)}`
    : "問題集がありません。";

  const targetFlags = selectedTargetFlags();
  const filteredCount = filterExamQuestions(set?.questions || [], targetFlags).length;
  const isResumeMode = examModeSelect.value === "resume";
  startExamButton.disabled = isResumeMode
    ? !state.pausedExam?.exam
    : !filteredCount;
  startExamButton.textContent = isResumeMode
    ? state.pausedExam?.exam
      ? "再開"
      : "中断データなし"
    : !filteredCount
      ? "対象の問題なし"
      : "スタート";
  targetFlagInputs.forEach((input) => {
    input.disabled = isResumeMode;
  });
  shuffleChoicesOption.disabled = isResumeMode;
  shuffleQuestionsOption.disabled = isResumeMode;
  questionLimitInput.disabled = isResumeMode;
  questionLimitHint.textContent = isResumeMode ? "" : `対象: ${filteredCount}問`;
  openEditButton.disabled = !set;
  exportActiveSetButton.disabled = !set;
  renameSetButton.disabled = !set;

  const existingReminder = dashboardView.querySelector(".export-reminder");
  if (existingReminder) existingReminder.remove();
  if (state.needsExportReminder) {
    dashboardView.insertAdjacentHTML(
      "afterbegin",
      '<div class="export-reminder">問題を編集しました。忘れずに JSONエクスポート してください。</div>',
    );
  }
}

function renderExam() {
  if (!state.exam) return;

  const total = state.exam.questions.length;
  const current = state.exam.questions[state.exam.currentIndex];
  const answered = answeredCount();
  const gradedAnswered = gradedAnsweredCount();
  const correctGradedAnswered = correctGradedAnsweredCount();
  const currentScoreRate = gradedAnswered ? `${Math.round((correctGradedAnswered / gradedAnswered) * 100)}%` : "-";
  const modeLabel = state.exam.mode === "instant" ? "都度採点" : "一括採点";
  appTitle.textContent = `${state.exam.setTitle} / ${modeLabel}`;
  questionCounter.textContent = `問題 ${state.exam.currentIndex + 1} / ${total}`;
  answeredCounter.textContent = `正答率 ${currentScoreRate} / ${answered}問回答済み`;
  progressFill.style.width = `${(gradedAnswered / total) * 100}%`;

  renderQuestion(current);
  renderQuestionNav();
  renderExamControls();
  renderSummary();
}

function renderQuestion(question) {
  if (state.editingExamQuestionId === question.id) {
    renderExamQuestionEditor(question);
    return;
  }

  const selectedIds = answerIds(state.exam.answers, question.id);
  const required = requiredAnswerCount(question);
  const multiple = required > 1;
  const graded = isQuestionGraded(question.id);
  const choicesHtml = question.choices
    .map((choice, index) => {
      const selected = selectedIds.includes(choice.id);
      const resultClass = graded ? (choice.isCorrect ? " correct" : selected ? " incorrect" : "") : "";
      const locked = graded || (multiple && !selected && selectedIds.length >= required);
      return `
        <button class="choice${selected ? " selected" : ""}${resultClass}" type="button" data-choice-id="${escapeAttribute(choice.id)}" aria-pressed="${selected}" ${locked ? 'aria-disabled="true"' : ""}>
          <span class="choice-marker">${index + 1}</span>
          <span>${escapeHtml(choice.text)}</span>
        </button>
      `;
    })
    .join("");

  const stateLabel = graded ? (isCorrectAnswer(question, state.exam.answers) ? "正解" : "不正解")
    : hasCompleteAnswer(question, state.exam.answers) ? "回答済み"
    : selectedIds.length ? "選択中" : "未回答";
  const flagHtml = `
    <div class="flag-controls" aria-label="問題フラグ">
      ${flagButtonHtml(question, "circle", "〇")}
      ${flagButtonHtml(question, "triangle", "△")}
      ${flagButtonHtml(question, "cross", "×")}
    </div>
  `;
  const explanationHtml = graded
    ? `<div class="explanation">${escapeHtml(question.explanation || "解説はありません。")}</div>`
    : "";

  examCard.innerHTML = `
    <div class="question-header">
      <span>${escapeHtml(question.id.toUpperCase())}</span>
      <span>${stateLabel}</span>
    </div>
    <div class="question-tools">
      <button class="secondary-button compact" id="editExamQuestionButton" type="button">編集</button>
    </div>
    <div class="question-text">${escapeHtml(question.text)}</div>
    ${multiple ? `<div class="selection-count">${required}つ選択（${selectedIds.length} / ${required}）</div>` : ""}
    <div class="choices">${choicesHtml}</div>
    ${explanationHtml}
    ${flagHtml}
  `;

  examCard.querySelectorAll(".choice").forEach((button) => {
    button.addEventListener("click", () => {
      if (button.getAttribute("aria-disabled") === "true") return;
      state.exam.answers[question.id] = toggleChoice(question, selectedIds, button.dataset.choiceId);
      render();
      [...examCard.querySelectorAll(".choice")].find((item) => item.dataset.choiceId === button.dataset.choiceId)?.focus();
    });
  });

  examCard.querySelectorAll(".flag-button").forEach((button) => {
    button.addEventListener("click", () => {
      setQuestionFlag(question.id, button.dataset.flag);
    });
  });

  examCard.querySelector("#editExamQuestionButton").addEventListener("click", () => {
    state.editingExamQuestionId = question.id;
    render();
  });
}

function renderExamQuestionEditor(question) {
  const source = state.sets.find((set) => set.id === state.exam.setId)?.questions.find((item) => item.id === question.id);
  const draft = isQuestionGraded(question.id) && source ? source : question;

  examCard.innerHTML = `
    <form class="exam-edit-form" id="examEditForm">
      <div class="question-header">
        <span>${escapeHtml(question.id.toUpperCase())} / 編集中</span>
        <span>保存または破棄してください</span>
      </div>
      <label>
        問題文
        <textarea id="examEditQuestionText" rows="5">${escapeHtml(draft.text)}</textarea>
      </label>
      <div class="choice-editor" aria-label="選択肢"></div>
      <label>
        解説
        <textarea id="examEditExplanation" rows="8">${escapeHtml(draft.explanation || "")}</textarea>
      </label>
      <div class="summary-actions">
        <button class="primary-button" type="submit">保存</button>
        <button class="secondary-button" id="discardExamEditButton" type="button">破棄</button>
      </div>
    </form>
  `;

  renderChoiceEditor(examCard.querySelector(".choice-editor"), draft.choices);
  examCard.querySelector("#examEditForm").addEventListener("submit", saveExamQuestionEdit);
  examCard.querySelector("#discardExamEditButton").addEventListener("click", () => {
    state.editingExamQuestionId = "";
    render();
  });
}

function choiceEditRow(choice) {
  return `<div class="choice-edit-row">
    <input type="checkbox" ${choice.isCorrect ? "checked" : ""}>
    <span class="choice-edit-index"></span>
    <input type="text" value="${escapeAttribute(choice.text)}" data-choice-id="${escapeAttribute(choice.id)}">
    <button class="secondary-button compact remove-choice" type="button">削除</button>
  </div>`;
}

function renderChoiceEditor(container, choices) {
  container.innerHTML = `${choices.map(choiceEditRow).join("")}
    <button class="secondary-button compact add-choice" type="button">選択肢を追加</button>`;
  function updateRows() {
    const rows = container.querySelectorAll(".choice-edit-row");
    rows.forEach((row, index) => {
      const number = index + 1;
      row.querySelector(".choice-edit-index").textContent = number;
      row.querySelector("input[type='checkbox']").setAttribute("aria-label", `選択肢 ${number} を正解にする`);
      row.querySelector("input[type='text']").setAttribute("aria-label", `選択肢 ${number}`);
      const remove = row.querySelector(".remove-choice");
      remove.disabled = rows.length <= 1;
      remove.setAttribute("aria-label", `選択肢 ${number} を削除`);
    });
  }
  container.onclick = (event) => {
    if (event.target.closest(".add-choice")) {
      const id = `choice-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
      const add = container.querySelector(".add-choice");
      add.insertAdjacentHTML("beforebegin", choiceEditRow({ id, text: "", isCorrect: false }));
      updateRows();
      add.previousElementSibling.querySelector("input[type='text']").focus();
    } else if (event.target.closest(".remove-choice")) {
      event.target.closest(".choice-edit-row").remove();
      updateRows();
      container.querySelector(".add-choice").focus();
    }
  };
  updateRows();
}

function readChoiceEditor(container) {
  const choices = [...container.querySelectorAll(".choice-edit-row")].map((row) => {
    const input = row.querySelector("input[type='text']");
    return {
      id: input.dataset.choiceId,
      text: input.value.trim() || "未入力の選択肢",
      isCorrect: row.querySelector("input[type='checkbox']").checked,
    };
  });
  if (choices.some((choice) => choice.isCorrect)) return choices;
  alert("正解を1つ以上選択してください。");
  container.querySelector("input[type='checkbox']")?.focus();
  return null;
}

function saveExamQuestionEdit(event) {
  event.preventDefault();
  const question = state.exam.questions.find((item) => item.id === state.editingExamQuestionId);
  if (!question) return;

  const form = event.currentTarget;
  const text = form.querySelector("#examEditQuestionText").value.trim() || "未入力の問題";
  const explanation = form.querySelector("#examEditExplanation").value.trim();
  const choices = readChoiceEditor(form.querySelector(".choice-editor"));
  if (!choices) return;
  if (!isQuestionGraded(question.id)) {
    Object.assign(question, { text, explanation, choices });
    const valid = new Set(choices.map((choice) => choice.id));
    const retained = answerIds(state.exam.answers, question.id).filter((id) => valid.has(id));
    state.exam.answers[question.id] = retained.length <= requiredAnswerCount(question) ? retained : [];
  }

  const set = state.sets.find((item) => item.id === state.exam.setId);
  const sourceQuestion = set?.questions.find((item) => item.id === question.id);
  if (sourceQuestion) {
    sourceQuestion.text = text;
    sourceQuestion.explanation = explanation;
    const edited = new Map(choices.map((choice) => [choice.id, choice]));
    const originalOrder = sourceQuestion.choices.map((choice) => choice.id);
    sourceQuestion.choices = clone([...new Set([...originalOrder, ...edited.keys()])]
      .filter((id) => edited.has(id)).map((id) => edited.get(id)));
    set.updatedAt = new Date().toISOString();
    saveSets();
  }

  state.exam.hasEdits = true;
  state.needsExportReminder = true;
  saveExportReminder();
  state.editingExamQuestionId = "";
  render();
}

function flagButtonHtml(question, flag, label) {
  return `
    <button class="flag-button flag-${flag} ${hasQuestionFlag(question, flag) ? "active" : ""}" type="button" data-flag="${flag}">
      ${label}
    </button>
  `;
}

function setQuestionFlag(questionId, flag) {
  const question = state.exam.questions.find((item) => item.id === questionId);
  if (!question) return;
  const flags = questionFlags(question);
  question.flags = flags.includes(flag) ? flags.filter((item) => item !== flag) : [...flags, flag];

  const set = state.sets.find((item) => item.id === state.exam.setId);
  const sourceQuestion = set?.questions.find((item) => item.id === questionId);
  if (sourceQuestion) {
    sourceQuestion.flags = [...question.flags];
    set.updatedAt = new Date().toISOString();
    saveSets();
  }
  render();
}

function renderQuestionNav() {
  questionNav.innerHTML = state.exam.questions
    .map((question, index) => {
      const complete = hasCompleteAnswer(question, state.exam.answers);
      const graded = isQuestionGraded(question.id);
      const resultClass = graded && complete ? (isCorrectAnswer(question, state.exam.answers) ? " correct" : " incorrect") : "";
      const answeredClass = complete ? " answered" : "";
      const currentClass = index === state.exam.currentIndex ? " current" : "";
      return `<button class="question-jump${answeredClass}${resultClass}${currentClass}" type="button" data-index="${index}">${index + 1}</button>`;
    })
    .join("");

  questionNav.querySelectorAll(".question-jump").forEach((button) => {
    button.addEventListener("click", () => {
      state.exam.currentIndex = Number(button.dataset.index);
      render();
    });
  });
}

function renderExamControls() {
  const question = state.exam.questions[state.exam.currentIndex];
  const isLast = state.exam.currentIndex === state.exam.questions.length - 1;
  const graded = isQuestionGraded(question.id);
  const hasAnswer = hasCompleteAnswer(question, state.exam.answers);

  prevButton.disabled = state.exam.currentIndex <= 0;
  nextButton.disabled = state.exam.currentIndex >= state.exam.questions.length - 1;
  pauseButton.disabled = state.exam.finished;

  if (state.exam.mode === "instant") {
    gradeButton.disabled = !hasAnswer || graded;
    gradeButton.textContent = graded ? (isLast ? "結果確認" : "採点済み") : "この問題を採点";
  } else {
    const allAnswered = answeredCount() === state.exam.questions.length;
    gradeButton.disabled = state.exam.finished || !allAnswered;
    gradeButton.textContent = state.exam.finished ? "採点済み" : allAnswered ? "まとめて採点" : "全問回答後に採点";
  }
}

function renderSummary() {
  if (!state.exam?.finished) {
    summaryPanel.classList.add("hidden");
    return;
  }

  const total = state.exam.questions.length;
  const correct = scoreForExam();
  const percent = total ? Math.round((correct / total) * 100) : 0;
  resultTitle.textContent = `${percent}% 正解`;
  resultDetail.textContent = state.exam.hasEdits
    ? `${total} 問中 ${correct} 問正解です。問題を編集したため、終了後に JSONエクスポート してください。`
    : `${total} 問中 ${correct} 問正解です。結果を保存してダッシュボードに戻れます。`;
  summaryPanel.classList.remove("hidden");
}

function gradeCurrentOrExam() {
  if (!state.exam) return;
  if (state.exam.mode === "instant") {
    const question = state.exam.questions[state.exam.currentIndex];
    if (isQuestionGraded(question.id) || !hasCompleteAnswer(question, state.exam.answers)) return;
    state.exam.gradedQuestions[question.id] = true;
    if (Object.keys(state.exam.gradedQuestions).length === state.exam.questions.length) {
      state.exam.finished = true;
    }
  } else {
    if (answeredCount() !== state.exam.questions.length) return;
    state.exam.questions.forEach((question) => {
      state.exam.gradedQuestions[question.id] = true;
    });
    state.exam.finished = true;
  }
  render();
}

function finishAttempt() {
  if (!state.exam) return;
  const total = state.exam.questions.length;
  const correct = scoreForExam();
  state.attempts.unshift({
    id: `attempt-${Date.now()}`,
    setId: state.exam.setId,
    setTitle: state.exam.setTitle,
    mode: state.exam.mode,
    questions: clone(state.exam.questions),
    editedDuringExam: Boolean(state.exam.hasEdits),
    total,
    correct,
    percent: total ? Math.round((correct / total) * 100) : 0,
    answers: clone(state.exam.answers),
    completedAt: new Date().toISOString(),
  });
  saveAttempts();
  state.pausedExam = null;
  savePausedExam();
  state.exam = null;
  state.editingExamQuestionId = "";
  showView("dashboard");
}

function pauseExam() {
  if (!state.exam) return;
  state.pausedExam = {
    exam: clone(state.exam),
    needsExportReminder: state.needsExportReminder,
    pausedAt: new Date().toISOString(),
  };
  savePausedExam();
  state.editingExamQuestionId = "";
  state.exam = null;
  showView("dashboard");
}

function renderEditor() {
  const set = activeSet();
  appTitle.textContent = `${set.title} / 編集`;
  if (!set.questions.length) {
    state.activeEditQuestionId = "";
  } else if (!set.questions.some((question) => question.id === state.activeEditQuestionId)) {
    state.activeEditQuestionId = set.questions[0].id;
  }

  editorList.innerHTML = set.questions
    .map(
      (question, index) => `
        <button class="editor-item${question.id === state.activeEditQuestionId ? " active" : ""}" type="button" data-question-id="${escapeAttribute(question.id)}">
          <strong>${index + 1}</strong>
          <span>${escapeHtml(question.text)}</span>
        </button>
      `,
    )
    .join("");

  editorList.querySelectorAll(".editor-item").forEach((button) => {
    button.addEventListener("click", () => {
      state.activeEditQuestionId = button.dataset.questionId;
      render();
    });
  });

  const question = set.questions.find((item) => item.id === state.activeEditQuestionId);
  editorForm.classList.toggle("hidden", !question);
  if (!question) return;

  editQuestionText.value = question.text;
  editExplanation.value = question.explanation || "";
  renderChoiceEditor(choiceEditor, question.choices);
}

function saveEditedQuestion(event) {
  event.preventDefault();
  const set = activeSet();
  const question = set.questions.find((item) => item.id === state.activeEditQuestionId);
  if (!question) return;

  const choices = readChoiceEditor(choiceEditor);
  if (!choices) return;
  question.text = editQuestionText.value.trim() || "未入力の問題";
  question.explanation = editExplanation.value.trim();
  question.choices = choices;
  set.updatedAt = new Date().toISOString();
  saveSets();
  render();
}

function addQuestion() {
  const set = activeSet();
  const nextNumber = set.questions.length + 1;
  const questionId = `q${String(nextNumber).padStart(3, "0")}-${Date.now()}`;
  const question = {
    id: questionId,
    text: "新しい問題文",
    explanation: "",
    flags: [],
    choices: [1, 2, 3, 4].map((number) => ({
      id: `${questionId}_c${String(number).padStart(3, "0")}`,
      text: `選択肢 ${number}`,
      isCorrect: number === 1,
    })),
  };
  set.questions.push(question);
  state.activeEditQuestionId = question.id;
  saveSets();
  render();
}

function deleteQuestion() {
  const set = activeSet();
  if (set.questions.length <= 1) return;
  set.questions = set.questions.filter((question) => question.id !== state.activeEditQuestionId);
  state.activeEditQuestionId = set.questions[0]?.id || "";
  saveSets();
  render();
}

function renderHistory() {
  appTitle.textContent = "過去の履歴";
  if (!state.attempts.length) {
    historyList.innerHTML = '<div class="empty">まだ履歴がありません。</div>';
    return;
  }

  historyList.innerHTML = state.attempts
    .map((attempt) => {
      const date = new Intl.DateTimeFormat("ja-JP", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(attempt.completedAt));
      const mode = attempt.mode === "instant" ? "都度採点" : "一括採点";
      const questions = attempt.questions || [];
      const answersHtml = questions.length
        ? questions
            .map((question, index) => {
              const selected = answerIds(attempt.answers, question.id);
              const choices = question.choices.filter((item) => selected.includes(item.id));
              const correct = isCorrectAnswer(question, attempt.answers);
              return `
                <li class="${correct ? "answer-correct" : "answer-incorrect"}">
                  <span>問${index + 1}</span>
                  <strong>${choices.length ? choices.map((choice) => escapeHtml(choice.text)).join("<br>") : "未回答"}</strong>
                  <em>${correct ? "正解" : "不正解"}</em>
                </li>
              `;
            })
            .join("")
        : '<li><span>詳細</span><strong>旧形式の履歴のため回答詳細はありません</strong><em>-</em></li>';
      return `
        <article class="history-card">
          <div class="history-main">
            <div>
              <strong>${escapeHtml(attempt.setTitle)}</strong>
              <small>${date} / ${mode}</small>
            </div>
            <details>
              <summary>回答を見る</summary>
              <ul class="answer-list">${answersHtml}</ul>
            </details>
          </div>
          <div class="history-score">
            <strong>${escapeHtml(attempt.percent)}%</strong>
            <span>${escapeHtml(attempt.correct)} / ${escapeHtml(attempt.total)}</span>
          </div>
        </article>
      `;
    })
    .join("");
}

function selectQuestionSet() {
  state.activeSetId = setSelect.value;
  state.activeEditQuestionId = "";
  saveSets();
  if (selectedTargetFlags().length) autofillQuestionLimit();
  else showQuestionLimitError();
  render();
}

function createQuestionSet() {
  const title = setNameInput.value.trim();
  if (!title) {
    setNameInput.focus();
    return;
  }

  const newSet = createEmptyQuestionSet(title);
  state.sets.push(newSet);
  state.activeSetId = newSet.id;
  state.activeEditQuestionId = "";
  saveSets();
  showView("editor");
}

function renameQuestionSet() {
  const set = activeSet();
  const title = setNameInput.value.trim();
  if (!set || !title) {
    setNameInput.focus();
    return;
  }

  set.title = title;
  set.updatedAt = new Date().toISOString();
  saveSets();
  render();
}

function formatDateTime(value) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("ja-JP", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function exportAppData() {
  exportJsonData({
    activeSetId: state.activeSetId,
    sets: state.sets,
    attempts: state.attempts,
    filePrefix: "exam-app-backup",
  });
}

function exportActiveQuestionSet() {
  const set = activeSet();
  if (!set) return;
  exportJsonData({
    activeSetId: set.id,
    sets: [set],
    attempts: [],
    filePrefix: `exam-app-${set.id}`,
  });
}

function exportJsonData({ activeSetId, sets, attempts, filePrefix }) {
  const exportedAt = new Date().toISOString();
  const exportSets = clone(sets);
  normalizeQuestionSetsFlags(exportSets);
  const exportAttempts = clone(attempts);
  normalizeAttemptQuestionFlags(exportAttempts);
  const data = {
    schema: "csv-exam-app",
    version: DATA_VERSION,
    exportedAt,
    activeSetId,
    sets: exportSets,
    attempts: exportAttempts.map((attempt) => ({ ...attempt, answers: normalizeAnswers(attempt.answers) })),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const date = exportedAt.slice(0, 10).replaceAll("-", "");
  link.href = url;
  link.download = `${filePrefix}-${date}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  state.needsExportReminder = false;
  saveExportReminder();
  render();
}

function importAppDataFromFile(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;

  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const data = JSON.parse(String(reader.result || ""));
      importAppData(data);
    } catch {
      alert("JSONファイルを読み込めませんでした。");
    }
  });
  reader.readAsText(file);
}

function importAppData(data) {
  if (!data || data.schema !== "csv-exam-app") {
    alert("このアプリのバックアップJSONではありません。");
    return;
  }
  if (![undefined, 1, DATA_VERSION].includes(data.version)) {
    alert("対応していないJSONのバージョンです。");
    return;
  }

  const sets = data.sets ?? (data.set ? [data.set] : []);
  if (!Array.isArray(sets) || !sets.length) {
    alert("取り込める問題集がありません。");
    return;
  }
  const invalidSetIndex = sets.findIndex((set) => !isValidQuestionSet(set));
  if (invalidSetIndex >= 0 || !hasUniqueIds(sets)) {
    alert(invalidSetIndex >= 0
      ? `問題集 ${invalidSetIndex + 1} の形式が不正です。問題・選択肢のIDが重複せず、正解が1件以上あることを確認してください。`
      : "問題集のIDが重複しています。");
    return;
  }
  const importedAttempts = data.attempts ?? [];
  if (!Array.isArray(importedAttempts) || !importedAttempts.every(isValidImportedAttempt)) {
    alert("履歴に無効な日付、回答、または問題データがあります。");
    return;
  }

  const skippedSetIds = new Set();
  const staleSets = sets.filter((set) => {
    const existing = state.sets.find((item) => item.id === set.id);
    return existing && isBefore(data.exportedAt, existing.updatedAt);
  });
  if (staleSets.length) {
    const names = staleSets.map((set) => `${set.title} (${set.id})`).join("\n");
    const shouldContinue = confirm(
      `インポートJSONの exportedAt が、既存問題集の更新日付より古い可能性があります。\n\n${names}\n\n更新すると、本文・選択肢・解説が古い内容に戻る可能性があります。更新しますか？`,
    );
    if (!shouldContinue) {
      staleSets.forEach((set) => skippedSetIds.add(set.id));
    }
  }

  let addedCount = 0;
  let updatedCount = 0;
  let flagConflictCount = 0;
  sets.forEach((set) => {
    if (skippedSetIds.has(set.id)) return;
    flagConflictCount += countFlagConflicts(set.questions);
    const existingIndex = state.sets.findIndex((item) => item.id === set.id);
    if (existingIndex >= 0) {
      state.sets[existingIndex] = mergeImportedQuestionSet(state.sets[existingIndex], set, data.exportedAt);
      updatedCount += 1;
    } else {
      state.sets.push(normalizeImportedQuestionSet(set, data.exportedAt));
      addedCount += 1;
    }
  });

  const existingAttemptIds = new Set(state.attempts.map((attempt) => attempt.id));
  let attemptCount = 0;
  importedAttempts.forEach((attempt) => {
    if (!attempt?.id || existingAttemptIds.has(attempt.id)) return;
    flagConflictCount += countFlagConflicts(attempt.questions ?? []);
    state.attempts.push({ ...attempt, answers: normalizeAnswers(attempt.answers) });
    existingAttemptIds.add(attempt.id);
    attemptCount += 1;
  });

  state.activeSetId = state.sets[0]?.id || "";
  state.activeEditQuestionId = "";
  state.editingExamQuestionId = "";
  state.exam = null;
  state.pausedExam = null;
  state.needsExportReminder = false;
  saveSets();
  saveAttempts();
  savePausedExam();
  saveExportReminder();
  const flagNotice = flagConflictCount
    ? `\n旧形式と新形式のフラグが異なる ${flagConflictCount} 問は、JSON内の flags を優先しました。`
    : "";
  alert(
    `インポートしました。\n追加: ${addedCount} 件\n更新: ${updatedCount} 件\n履歴追加: ${attemptCount} 件\nスキップ: ${skippedSetIds.size} 件${flagNotice}`,
  );
  showView("dashboard");
}

function mergeImportedQuestionSet(existingSet, importedSet, exportedAt) {
  const existingFlags = new Map(existingSet.questions.map((question) => [question.id, normalizeQuestionFlagValue(question)]));
  const mergedSet = normalizeImportedQuestionSet(importedSet, exportedAt);
  mergedSet.questions = mergedSet.questions.map((question) => ({
    ...question,
    flags: existingFlags.get(question.id) || question.flags || [],
  }));
  normalizeQuestionsFlags(mergedSet.questions);
  return mergedSet;
}

function normalizeImportedQuestionSet(set, exportedAt) {
  const normalized = clone(set);
  normalized.updatedAt = set.updatedAt || exportedAt || new Date().toISOString();
  normalizeQuestionsFlags(normalized.questions);
  return normalized;
}

function isBefore(left, right) {
  const leftTime = Date.parse(left || "");
  const rightTime = Date.parse(right || "");
  return Number.isFinite(leftTime) && Number.isFinite(rightTime) && leftTime < rightTime;
}

function isValidQuestionSet(set) {
  return (
    set &&
    isValidId(set.id) &&
    typeof set.title === "string" &&
    (set.updatedAt == null || Number.isFinite(Date.parse(set.updatedAt))) &&
    isValidQuestionList(set.questions)
  );
}

function isValidId(value) {
  return typeof value === "string" && Boolean(value.trim()) && !/[\r\n]/.test(value);
}

function hasUniqueIds(items) {
  return new Set(items.map((item) => item.id)).size === items.length;
}

function isValidQuestionList(questions) {
  return Array.isArray(questions) && questions.every((question) =>
    question &&
    isValidId(question.id) &&
    typeof question.text === "string" &&
    Array.isArray(question.choices) &&
    question.choices.every((choice) =>
      choice && isValidId(choice.id) && typeof choice.text === "string" && typeof choice.isCorrect === "boolean",
    ) &&
    hasUniqueIds(question.choices) &&
    requiredAnswerCount(question) > 0,
  ) && hasUniqueIds(questions);
}

function isValidImportedAttempt(attempt) {
  if (!attempt || !isValidId(attempt.id) || !Number.isFinite(Date.parse(attempt.completedAt))) return false;
  if (attempt.questions == null) return true;
  if (!isValidQuestionList(attempt.questions)) return false;
  const answers = attempt.answers ?? {};
  if (typeof answers !== "object" || Array.isArray(answers)) return false;
  const byId = new Map(attempt.questions.map((question) => [question.id, question]));
  return Object.entries(answers).every(([id, answer]) => {
    const question = byId.get(id);
    const ids = Array.isArray(answer) ? answer : [answer];
    return question && new Set(ids).size === ids.length &&
      ids.length <= requiredAnswerCount(question) &&
      ids.every((choiceId) => question.choices.some((choice) => choice.id === choiceId));
  });
}

function render() {
  if (state.view === "dashboard") renderDashboard();
  if (state.view === "exam") renderExam();
  if (state.view === "editor") renderEditor();
  if (state.view === "history") renderHistory();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll("\n", " ");
}

dashboardButton.addEventListener("click", () => showView("dashboard"));
setSelect.addEventListener("change", selectQuestionSet);
createSetButton.addEventListener("click", createQuestionSet);
renameSetButton.addEventListener("click", renameQuestionSet);
startExamButton.addEventListener("click", startExam);
targetFlagInputs.forEach((input) => {
  input.addEventListener("change", () => {
    autofillQuestionLimit();
    render();
  });
});
examModeSelect.addEventListener("change", () => {
  showQuestionLimitError();
  render();
});
questionLimitInput.addEventListener("input", () => showQuestionLimitError());
questionLimitInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !startExamButton.disabled) startExam();
});
openEditButton.addEventListener("click", () => showView("editor"));
openHistoryButton.addEventListener("click", () => showView("history"));
exportDataButton.addEventListener("click", exportAppData);
exportActiveSetButton.addEventListener("click", exportActiveQuestionSet);
importDataButton.addEventListener("click", () => importDataInput.click());
importDataInput.addEventListener("change", importAppDataFromFile);
gradeButton.addEventListener("click", gradeCurrentOrExam);
pauseButton.addEventListener("click", pauseExam);
reviewButton.addEventListener("click", () => examCard.scrollIntoView({ behavior: "smooth", block: "start" }));
finishButton.addEventListener("click", finishAttempt);
editorForm.addEventListener("submit", saveEditedQuestion);
addQuestionButton.addEventListener("click", addQuestion);
deleteQuestionButton.addEventListener("click", deleteQuestion);
clearHistoryButton.addEventListener("click", () => {
  state.attempts = [];
  saveAttempts();
  render();
});

prevButton.addEventListener("click", () => {
  state.exam.currentIndex -= 1;
  render();
});

nextButton.addEventListener("click", () => {
  state.exam.currentIndex += 1;
  render();
});

async function init() {
  loadLocalState();
  if (!state.sets.length) {
    const response = await fetch(DATA_URL);
    if (!response.ok) throw new Error(`CSV を読み込めませんでした: ${response.status}`);
    state.sets = [createDefaultSet(groupQuestions(parseCsv(await response.text())))];
    state.activeSetId = state.sets[0].id;
    saveSets();
  }
  if (!state.activeSetId || !state.sets.some((set) => set.id === state.activeSetId)) {
    state.activeSetId = state.sets[0]?.id || "";
  }
  saveSets();
  if (normalizeAttemptQuestionFlags(state.attempts)) saveAttempts();
  const pausedQuestions = state.pausedExam?.exam?.questions;
  if (pausedQuestions && normalizeQuestionsFlags(pausedQuestions)) savePausedExam();
  showView("dashboard");
}

init().catch((error) => {
  dashboardView.innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("service-worker.js").catch(() => {});
  });
}
