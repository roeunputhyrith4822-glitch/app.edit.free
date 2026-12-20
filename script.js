const views = {
  home: document.getElementById("view-home"),
  editor: document.getElementById("view-editor"),
  files: document.getElementById("view-files")
};
const navItems = [...document.querySelectorAll(".nav-item")];

const backBtn = document.getElementById("backBtn");
const filesBackBtn = document.getElementById("filesBackBtn");
const homeToFilesBtn = document.getElementById("homeToFilesBtn");
const clearFilesBtn = document.getElementById("clearFilesBtn");
const comparisonBtn = document.getElementById("comparisonBtn");
const saveBtn = document.getElementById("saveBtn");
const fileInput = document.getElementById("fileInput");

const stage = document.getElementById("stage");
const divider = document.getElementById("divider");
const afterTag = document.getElementById("afterTag");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const soundBtn = document.getElementById("soundBtn");

// Video element ក្នុង memory (មិនបង្ហាញ player ជាន់លើ UI ទេ)
const video = document.createElement("video");
video.playsInline = true;
video.preload = "metadata";

const timelineBar = document.getElementById("timelineBar");
const playToggleBtn = document.getElementById("playToggleBtn");
const timeReadout = document.getElementById("timeReadout");
const seekSlider = document.getElementById("seekSlider");

const modeRow = document.getElementById("modeRow");
const longVideoToggle = document.getElementById("longVideoToggle");
const limitReadout = document.getElementById("limitReadout");
const intensityBtn = document.getElementById("intensityBtn");
const intensityBox = document.getElementById("intensityBox");
const intensitySlider = document.getElementById("intensitySlider");
const intensityVal = document.getElementById("intensityVal");
const statusText = document.getElementById("statusText");
const filesList = document.getElementById("filesList");

const processModal = document.getElementById("processModal");
const processTitle = document.getElementById("processTitle");
const processTime = document.getElementById("processTime");
const processBar = document.getElementById("processBar");
const viewLaterBtn = document.getElementById("viewLaterBtn");
const cancelProcessBtn = document.getElementById("cancelProcessBtn");

const offCanvas = document.createElement("canvas");
const offCtx = offCanvas.getContext("2d");

let mode = "photo";
let preset = "original";
let intensityEnabled = false;
let comparisonOn = true;
let split = 50;
let img = new Image();
let hasMedia = false;
let rafId = null;
let isSeeking = false;

let audioCtx = null;
let audioDest = null;
let recorder = null;
let viewLaterMode = false;
let exportLimitTimer = null;
let db = null;

const MAX_NORMAL_SEC = 180;
const MAX_30M_SEC = 1800;

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "00:00";
  const t = Math.floor(sec);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

function openDb() {
  return new Promise((resolve) => {
    const req = indexedDB.open("wink_ultra_db", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("files", { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => { db = req.result; resolve(db); };
    req.onerror = () => resolve(null);
  });
}

async function saveFileRecord(name, type, blob) {
  if (!db) await openDb();
  if (!db) return;
  const tx = db.transaction("files", "readwrite");
  tx.objectStore("files").add({ name, type, blob, createdAt: Date.now() });
}

async function renderFiles() {
  if (!db) await openDb();
  filesList.innerHTML = "";
  if (!db) return;
  const tx = db.transaction("files", "readonly");
  const req = tx.objectStore("files").getAll();
  req.onsuccess = () => {
    const rows = (req.result || []).reverse();
    if (!rows.length) {
      filesList.innerHTML = `<p style="color:#9ca3af;text-align:center;font-size:13px;">មិនទាន់មានឯកសារ</p>`;
      return;
    }
    for (const r of rows) {
      const url = URL.createObjectURL(r.blob);
      const card = document.createElement("div");
      card.className = "file-card";
      card.innerHTML = `<div><strong>${r.name}</strong><small>${r.type} · ${(r.blob.size / 1048576).toFixed(2)} MB</small></div><a href="${url}" download="${r.name}">Download</a>`;
      filesList.appendChild(card);
    }
  };
}

function setView(tab) {
  Object.values(views).forEach((v) => v.classList.remove("active"));
  navItems.forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));

  if (tab === "home") {
    views.home.classList.add("active");
  } else if (tab === "files") {
    views.files.classList.add("active");
    renderFiles();
  } else {
    mode = tab;
    fileInput.accept = mode === "video" ? "video/*" : "image/*";
    soundBtn.hidden = mode !== "video";
    timelineBar.hidden = mode !== "video";
    views.editor.classList.add("active");
  }
}

document.getElementById("goPhotoBtn").addEventListener("click", () => setView("photo"));
document.getElementById("goVideoBtn").addEventListener("click", () => setView("video"));
homeToFilesBtn.addEventListener("click", () => setView("files"));
backBtn.addEventListener("click", () => setView("home"));
filesBackBtn.addEventListener("click", () => setView("home"));
navItems.forEach((b) => b.addEventListener("click", () => setView(b.dataset.tab)));

document.querySelectorAll(".feat[data-go]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const go = btn.dataset.go;
    if (btn.dataset.modePreset) setPreset(btn.dataset.modePreset);
    if (btn.dataset.open30m) {
      longVideoToggle.checked = true;
      updateLimitLabel();
    }
    setView(go);
  });
});

clearFilesBtn.addEventListener("click", async () => {
  if (!db) await openDb();
  if (!db) return;
  const tx = db.transaction("files", "readwrite");
  tx.objectStore("files").clear();
  tx.oncomplete = renderFiles;
});

function updateLimitLabel() {
  limitReadout.textContent = longVideoToggle.checked ? "Max 30:00" : "Max 03:00";
}
longVideoToggle.addEventListener("change", updateLimitLabel);

function setPreset(name) {
  preset = name;
  modeRow.querySelectorAll(".mode-btn").forEach((b) => b.classList.toggle("active", b.dataset.preset === name));
  afterTag.textContent = name === "ultra" ? "After (Ultra HD)" : name === "portrait" ? "After (Portrait)" : "After";
  if (mode === "photo" && hasMedia) renderSource(img);
}
modeRow.addEventListener("click", (e) => {
  const btn = e.target.closest(".mode-btn");
  if (btn) setPreset(btn.dataset.preset);
});

comparisonBtn.addEventListener("click", () => {
  comparisonOn = !comparisonOn;
  comparisonBtn.classList.toggle("active", comparisonOn);
  divider.classList.toggle("hidden", !comparisonOn);
  if (mode === "photo" && hasMedia) renderSource(img);
});

intensityBtn.addEventListener("click", () => {
  intensityEnabled = true;
  intensityBox.hidden = false;
  intensityBtn.textContent = "Intensity Enabled";
  if (mode === "photo" && hasMedia) renderSource(img);
});

intensitySlider.addEventListener("input", () => {
  intensityVal.textContent = `${intensitySlider.value}%`;
  if (mode === "photo" && hasMedia) renderSource(img);
});

function getFilter() {
  const k = intensityEnabled ? Number(intensitySlider.value) / 100 : 0;
  if (preset === "ultra") {
    return `brightness(${103 + k * 8}%) contrast(${112 + k * 25}%) saturate(${110 + k * 18}%)`;
  }
  if (preset === "portrait") {
    return `brightness(${108 + k * 12}%) contrast(${102 + k * 10}%) saturate(${112 + k * 14}%) blur(${0.35 * (1 - k * 0.5)}px)`;
  }
  return `brightness(${100 + k * 5}%) contrast(${100 + k * 8}%) saturate(${100 + k * 8}%)`;
}

function resizeCanvas() {
  const srcW = mode === "video" ? video.videoWidth : img.naturalWidth;
  const srcH = mode === "video" ? video.videoHeight : img.naturalHeight;
  if (!srcW || !srcH) return;
  const targetH = Math.min(srcH, mode === "video" ? 1080 : 1600);
  canvas.height = targetH;
  canvas.width = Math.round((srcW / srcH) * targetH);
  if (mode === "photo") renderSource(img);
}

function renderSource(source, forceFullAfter = false) {
  const w = canvas.width;
  const h = canvas.height;
  if (!w || !h) return;
  offCanvas.width = w;
  offCanvas.height = h;
  offCtx.filter = getFilter();
  offCtx.drawImage(source, 0, 0, w, h);

  const effectiveSplit = forceFullAfter || !comparisonOn ? 100 : split;
  const splitX = Math.round((effectiveSplit / 100) * w);
  divider.style.left = `${effectiveSplit}%`;

  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, splitX, h);
  ctx.clip();
  ctx.drawImage(source, 0, 0, w, h);
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.rect(splitX, 0, w - splitX, h);
  ctx.clip();
  ctx.drawImage(offCanvas, 0, 0, w, h);
  ctx.restore();
}

function syncTimeline() {
  if (mode !== "video") return;
  const cur = video.currentTime || 0;
  const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
  timeReadout.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
  playToggleBtn.textContent = video.paused ? "▶" : "❚❚";
  if (!isSeeking && dur > 0) seekSlider.value = String(Math.round((cur / dur) * 1000));

  if (recorder && recorder.state === "recording") {
    const cap = Math.min(dur || MAX_30M_SEC, longVideoToggle.checked ? MAX_30M_SEC : MAX_NORMAL_SEC);
    const pct = Math.min(100, Math.round((cur / cap) * 100));
    processTitle.textContent = `Processing ${pct}%`;
    processTime.textContent = `${formatTime(cur)} / ${formatTime(cap)}`;
    processBar.style.width = `${pct}%`;
  }
}

function loopVideo() {
  if (mode !== "video" || !hasMedia) return;
  if (video.readyState >= 2) renderSource(video, recorder && recorder.state === "recording");
  syncTimeline();
  rafId = requestAnimationFrame(loopVideo);
}

playToggleBtn.addEventListener("click", async () => {
  if (mode !== "video") return;
  if (video.paused) {
    video.muted = false;
    video.volume = 1;
    if (audioCtx && audioCtx.state === "suspended") await audioCtx.resume().catch(() => {});
    await video.play().catch(() => {});
  } else {
    video.pause();
  }
  syncTimeline();
});

seekSlider.addEventListener("pointerdown", () => { isSeeking = true; });
seekSlider.addEventListener("input", () => {
  if (!Number.isFinite(video.duration) || video.duration <= 0) return;
  timeReadout.textContent = `${formatTime((Number(seekSlider.value) / 1000) * video.duration)} / ${formatTime(video.duration)}`;
});
seekSlider.addEventListener("change", () => {
  if (Number.isFinite(video.duration) && video.duration > 0) {
    video.currentTime = (Number(seekSlider.value) / 1000) * video.duration;
    if (video.readyState >= 2) renderSource(video);
  }
  isSeeking = false;
  syncTimeline();
});

video.addEventListener("timeupdate", syncTimeline);
video.addEventListener("loadedmetadata", syncTimeline);
video.addEventListener("play", syncTimeline);
video.addEventListener("pause", syncTimeline);

stage.addEventListener("pointerdown", (e) => {
  if (!comparisonOn) return;
  const update = (ev) => {
    const r = stage.getBoundingClientRect();
    split = Math.max(0, Math.min(100, ((ev.clientX - r.left) / r.width) * 100));
    if (mode === "photo" && hasMedia) renderSource(img);
  };
  update(e);
  const move = (ev) => update(ev);
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
});

soundBtn.addEventListener("click", async () => {
  video.muted = !video.muted;
  video.volume = 1;
  if (audioCtx && audioCtx.state === "suspended") await audioCtx.resume().catch(() => {});
  soundBtn.textContent = video.muted ? "🔇 Unmute" : "🔊 Sound On";
  if (video.paused) video.play().catch(() => {});
});

fileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  cancelAnimationFrame(rafId);
  const url = URL.createObjectURL(file);

  if (file.type.startsWith("video/")) {
    mode = "video";
    setView("video");
    video.src = url;
    video.muted = false;
    video.volume = 1;
    video.onloadedmetadata = () => {
      hasMedia = true;
      resizeCanvas();
      saveBtn.disabled = false;
      soundBtn.textContent = "🔊 Sound On";
      video.play().catch(() => {});
      loopVideo();
      statusText.textContent = "វីដេអូរួចរាល់";
    };
  } else {
    mode = "photo";
    setView("photo");
    img.onload = () => {
      hasMedia = true;
      resizeCanvas();
      saveBtn.disabled = false;
      statusText.textContent = "រូបភាពរួចរាល់";
    };
    img.src = url;
  }
});

viewLaterBtn.addEventListener("click", () => {
  viewLaterMode = true;
  processModal.hidden = true;
  setView("files");
});

cancelProcessBtn.addEventListener("click", () => {
  clearTimeout(exportLimitTimer);
  if (recorder && recorder.state === "recording") recorder.stop();
  processModal.hidden = true;
});

saveBtn.addEventListener("click", async () => {
  if (!hasMedia) return;

  if (mode === "photo") {
    renderSource(img, true);
    canvas.toBlob(async (blob) => {
      renderSource(img, false);
      if (!blob) return;
      await saveFileRecord(`wink_${preset}.png`, "image/png", blob);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `wink_${preset}.png`;
      a.click();
      statusText.textContent = "Saved to My Files!";
    }, "image/png");
    return;
  }

  if (recorder && recorder.state === "recording") {
    recorder.stop();
    return;
  }

  video.muted = false;
  video.volume = 1;
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioCtx();
    const src = audioCtx.createMediaElementSource(video);
    audioDest = audioCtx.createMediaStreamDestination();
    src.connect(audioCtx.destination);
    src.connect(audioDest);
  }
  if (audioCtx.state === "suspended") await audioCtx.resume().catch(() => {});

  const tracks = [
    ...canvas.captureStream(30).getVideoTracks(),
    ...(audioDest ? audioDest.stream.getAudioTracks() : [])
  ];
  recorder = new MediaRecorder(new MediaStream(tracks));
  const chunks = [];
  viewLaterMode = false;

  recorder.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);
  recorder.onstop = async () => {
    clearTimeout(exportLimitTimer);
    processModal.hidden = true;
    const blob = new Blob(chunks, { type: "video/webm" });
    await saveFileRecord(`wink_${preset}.webm`, "video/webm", blob);
    if (!viewLaterMode) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `wink_${preset}.webm`;
      a.click();
    }
    statusText.textContent = "Video Saved to My Files!";
  };

  const maxSec = longVideoToggle.checked ? MAX_30M_SEC : MAX_NORMAL_SEC;
  const dur = Number.isFinite(video.duration) && video.duration > 0 ? Math.min(video.duration, maxSec) : maxSec;

  processBar.style.width = "0%";
  processTitle.textContent = "Processing 0%";
  processTime.textContent = `00:00 / ${formatTime(dur)}`;
  processModal.hidden = false;

  recorder.start(500);
  video.currentTime = 0;
  await video.play().catch(() => {});

  exportLimitTimer = setTimeout(() => {
    if (recorder && recorder.state === "recording") recorder.stop();
  }, dur * 1000);

  video.onended = () => {
    if (recorder && recorder.state === "recording") recorder.stop();
  };
});

updateLimitLabel();
openDb();
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {});
  });
}

const targetH = Math.min(srcH, mode === "video" ? 720 : 1440);
const tracks = [
  ...canvas.captureStream(24).getVideoTracks(),
  ...(audioDest ? audioDest.stream.getAudioTracks() : [])
];
recorder = new MediaRecorder(new MediaStream(tracks), {
  videoBitsPerSecond: 2_500_000
});
