const layerA = document.getElementById('layerA');
const layerB = document.getElementById('layerB');
const emptyState = document.getElementById('emptyState');
const captionBar = document.getElementById('captionBar');
const captionName = document.getElementById('captionName');
const captionMeta = document.getElementById('captionMeta');
const slideCounter = document.getElementById('slideCounter');
const progressFill = document.getElementById('progressFill');
const liveDot = document.getElementById('liveDot');
const connectionLabel = document.getElementById('connectionLabel');
const queueBadge = document.getElementById('queueBadge');
const tvToast = document.getElementById('tvToast');
const nextBtn = document.getElementById('nextBtn');
const fullscreenBtn = document.getElementById('fullscreenBtn');

let slideDurationMs = 6000;
let ambientPhotos = [];
let priorityQueue = [];
let ambientIndex = 0;
let currentPhoto = null;
let activeLayer = 'A';
let slideTimer = null;
let progressTimer = null;
let slideStartedAt = 0;
let toastTimer = null;

function showToast(message) {
  clearTimeout(toastTimer);
  tvToast.textContent = message;
  tvToast.classList.add('visible');
  toastTimer = setTimeout(() => {
    tvToast.classList.remove('visible');
  }, 4200);
}

function updateQueueBadge() {
  if (priorityQueue.length > 0) {
    queueBadge.textContent = `• ${priorityQueue.length} queued`;
  } else if (ambientPhotos.length > 0) {
    queueBadge.textContent = `• ${ambientPhotos.length} total`;
  } else {
    queueBadge.textContent = '';
  }
}

function renderSlide(photo, isReturningReplay = false) {
  currentPhoto = photo;

  if (!photo) {
    layerA.classList.remove('active');
    layerB.classList.remove('active');
    emptyState.classList.remove('hidden');
    captionBar.classList.add('hidden');
    progressFill.style.width = '0%';
    updateQueueBadge();
    return;
  }

  emptyState.classList.add('hidden');
  captionBar.classList.remove('hidden');

  const incomingLayer = activeLayer === 'A' ? layerB : layerA;
  const outgoingLayer = activeLayer === 'A' ? layerA : layerB;
  activeLayer = activeLayer === 'A' ? 'B' : 'A';

  const img = document.createElement('img');
  img.src = photo.url;
  img.alt = `Photo by ${photo.visitorName}`;

  incomingLayer.innerHTML = '';
  incomingLayer.appendChild(img);

  // Force reflow so transition plays smoothly
  void incomingLayer.offsetWidth;
  incomingLayer.classList.add('active');
  outgoingLayer.classList.remove('active');

  captionName.innerHTML = '';
  captionName.appendChild(document.createTextNode(photo.visitorName));
  if (isReturningReplay || photo._isReturning) {
    const chip = document.createElement('span');
    chip.className = 'returning-chip';
    chip.textContent = 'Returning Visitor';
    captionName.appendChild(chip);
  }

  const uploadedDate = new Date(photo.uploadedAt);
  captionMeta.textContent = `Shared ${uploadedDate.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })}`;

  const totalCount = Math.max(ambientPhotos.length, 1);
  const currentIdx = Math.max(
    ambientPhotos.findIndex((p) => p.id === photo.id) + 1,
    1
  );
  slideCounter.textContent = `${currentIdx} / ${totalCount}`;
  updateQueueBadge();
}

function startProgressBar() {
  clearInterval(progressTimer);
  slideStartedAt = Date.now();
  progressFill.style.width = '0%';

  progressTimer = setInterval(() => {
    const elapsed = Date.now() - slideStartedAt;
    const pct = Math.min((elapsed / slideDurationMs) * 100, 100);
    progressFill.style.width = `${pct}%`;
  }, 80);
}

function advanceSlide(forceImmediate = false) {
  clearTimeout(slideTimer);

  let nextItem = null;
  if (priorityQueue.length > 0) {
    nextItem = priorityQueue.shift();
  } else if (ambientPhotos.length > 0) {
    nextItem = ambientPhotos[ambientIndex % ambientPhotos.length];
    ambientIndex = (ambientIndex + 1) % ambientPhotos.length;
  }

  if (!nextItem) {
    clearInterval(progressTimer);
    renderSlide(null);
    return;
  }

  // Avoid repeating the exact same single photo unnecessarily unless it's the only one
  if (
    !forceImmediate &&
    currentPhoto &&
    nextItem.id === currentPhoto.id &&
    ambientPhotos.length > 1
  ) {
    nextItem = ambientPhotos[ambientIndex % ambientPhotos.length];
    ambientIndex = (ambientIndex + 1) % ambientPhotos.length;
  }

  renderSlide(nextItem, Boolean(nextItem._isReturning));
  startProgressBar();

  slideTimer = setTimeout(() => {
    advanceSlide(false);
  }, slideDurationMs);
}

async function hydrateInitialPhotos() {
  try {
    const res = await fetch('/api/slideshow/photos');
    if (!res.ok) return;
    const data = await res.json();
    slideDurationMs = data.slideDurationMs || 6000;
    ambientPhotos = data.photos || [];
    if (ambientPhotos.length > 0) {
      advanceSlide(true);
    } else {
      renderSlide(null);
    }
  } catch {
    renderSlide(null);
  }
}

function connectStream() {
  const source = new EventSource('/api/slideshow/stream');

  source.addEventListener('connected', () => {
    liveDot.classList.remove('offline');
    connectionLabel.textContent = 'Live Display Connected';
  });

  source.addEventListener('photos_added', (event) => {
    const payload = JSON.parse(event.data);
    const { visitor, isReturning, newPhotos = [], previousPhotos = [] } = payload;

    const existingIds = new Set(ambientPhotos.map((p) => p.id));
    for (const photo of newPhotos) {
      if (!existingIds.has(photo.id)) {
        ambientPhotos.push(photo);
        existingIds.add(photo.id);
      }
    }

    const taggedNew = newPhotos.map((p) => ({ ...p, _isReturning: isReturning }));
    const taggedPrev = isReturning
      ? previousPhotos.map((p) => ({ ...p, _isReturning: true }))
      : [];

    // FIFO queue for concurrent uploads: new photos play immediately, followed by returning visitor's previous photos
    const wasIdle = !currentPhoto;
    const queueWasEmpty = priorityQueue.length === 0;
    priorityQueue.push(...taggedNew, ...taggedPrev);

    showToast(
      isReturning
        ? `Welcome back, ${visitor.name}! Queuing ${newPhotos.length} new + ${previousPhotos.length} previous photo(s).`
        : `New upload from ${visitor.name}! Playing now.`
    );

    if (wasIdle || queueWasEmpty) {
      advanceSlide(true);
    } else {
      updateQueueBadge();
    }
  });

  source.addEventListener('photos_revoked', (event) => {
    const { visitorId } = JSON.parse(event.data);
    ambientPhotos = ambientPhotos.filter((p) => p.visitorId !== visitorId);
    priorityQueue = priorityQueue.filter((p) => p.visitorId !== visitorId);

    if (currentPhoto && currentPhoto.visitorId === visitorId) {
      advanceSlide(true);
    } else {
      updateQueueBadge();
    }
  });

  source.onerror = () => {
    liveDot.classList.add('offline');
    connectionLabel.textContent = 'Reconnecting...';
  };
}

nextBtn.addEventListener('click', () => advanceSlide(true));

fullscreenBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') {
    advanceSlide(true);
  } else if (e.key.toLowerCase() === 'f') {
    fullscreenBtn.click();
  }
});

hydrateInitialPhotos();
connectStream();
