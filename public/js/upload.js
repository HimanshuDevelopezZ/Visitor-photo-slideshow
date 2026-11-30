const form = document.getElementById('uploadForm');
const nameInput = document.getElementById('visitorName');
const passcodeInput = document.getElementById('visitorPasscode');
const dropzone = document.getElementById('dropzone');
const photoInput = document.getElementById('photoInput');
const previewGrid = document.getElementById('previewGrid');
const consentCheckbox = document.getElementById('consentCheckbox');
const submitBtn = document.getElementById('submitBtn');
const selectionSummary = document.getElementById('selectionSummary');
const statusBanner = document.getElementById('statusBanner');
const limitsHint = document.getElementById('limitsHint');
const returningBanner = document.getElementById('returningBanner');
const returningTitle = document.getElementById('returningTitle');
const returningMeta = document.getElementById('returningMeta');
const revokeBtn = document.getElementById('revokeBtn');

let appConfig = { maxFileSizeMb: 5, maxFilesPerUpload: 5 };
let selectedFiles = [];
let currentVisitorId = null;
let lookupTimer = null;

async function loadConfig() {
  try {
    const res = await fetch('/api/config');
    if (res.ok) {
      appConfig = await res.json();
      limitsHint.textContent = `JPEG, PNG, WebP, or GIF • Up to ${appConfig.maxFilesPerUpload} photos, ${appConfig.maxFileSizeMb} MB each`;
    }
  } catch {
    // Keep default config hints if offline
  }
}

function showStatus(message, type) {
  statusBanner.textContent = message;
  statusBanner.className = `status-banner ${type}`;
}

function clearStatus() {
  statusBanner.textContent = '';
  statusBanner.className = 'status-banner hidden';
}

function renderPreviews() {
  previewGrid.innerHTML = '';
  selectedFiles.forEach((file, index) => {
    const card = document.createElement('div');
    card.className = 'preview-item';

    const img = document.createElement('img');
    img.alt = file.name;
    img.src = URL.createObjectURL(file);
    img.onload = () => URL.revokeObjectURL(img.src);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'preview-remove';
    removeBtn.setAttribute('aria-label', `Remove ${file.name}`);
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', () => {
      selectedFiles.splice(index, 1);
      renderPreviews();
    });

    card.appendChild(img);
    card.appendChild(removeBtn);
    previewGrid.appendChild(card);
  });

  if (selectedFiles.length === 0) {
    selectionSummary.textContent = 'No photos selected yet';
  } else {
    const totalMb = (
      selectedFiles.reduce((sum, f) => sum + f.size, 0) /
      (1024 * 1024)
    ).toFixed(2);
    selectionSummary.textContent = `${selectedFiles.length} photo(s) ready (${totalMb} MB)`;
  }
}

function addFiles(fileList) {
  clearStatus();
  const maxBytes = appConfig.maxFileSizeMb * 1024 * 1024;
  const incoming = Array.from(fileList || []);

  for (const file of incoming) {
    if (selectedFiles.length >= appConfig.maxFilesPerUpload) {
      showStatus(`You can upload at most ${appConfig.maxFilesPerUpload} photos per check-in.`, 'error');
      break;
    }
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      showStatus(`"${file.name}" is not a supported image format.`, 'error');
      continue;
    }
    if (file.size > maxBytes) {
      showStatus(`"${file.name}" exceeds the ${appConfig.maxFileSizeMb} MB size limit.`, 'error');
      continue;
    }
    selectedFiles.push(file);
  }

  renderPreviews();
}

async function lookupVisitor() {
  const name = nameInput.value.trim();
  const passcode = passcodeInput.value.trim();

  if (name.length < 2) {
    returningBanner.classList.add('hidden');
    currentVisitorId = null;
    return;
  }

  try {
    const res = await fetch('/api/visitors/lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, passcode }),
    });
    if (!res.ok) return;

    const data = await res.json();
    if (data.found && data.visitor) {
      currentVisitorId = data.visitor.id;
      returningTitle.textContent = `Welcome back, ${data.visitor.name}!`;
      returningMeta.textContent = `Visit #${data.visitor.visitCount + 1} • ${data.previousPhotoCount} previous photo(s) will also replay on the display.`;
      returningBanner.classList.remove('hidden');
    } else {
      currentVisitorId = null;
      returningBanner.classList.add('hidden');
    }
  } catch {
    // Ignore transient lookup failures
  }
}

function scheduleLookup() {
  clearTimeout(lookupTimer);
  lookupTimer = setTimeout(lookupVisitor, 350);
}

nameInput.addEventListener('input', scheduleLookup);
passcodeInput.addEventListener('input', scheduleLookup);

dropzone.addEventListener('click', () => photoInput.click());
dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    photoInput.click();
  }
});

photoInput.addEventListener('change', (e) => {
  addFiles(e.target.files);
  photoInput.value = '';
});

dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('drag-over');
});

dropzone.addEventListener('dragleave', () => {
  dropzone.classList.remove('drag-over');
});

dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('drag-over');
  addFiles(e.dataTransfer.files);
});

revokeBtn.addEventListener('click', async () => {
  if (!currentVisitorId) return;
  revokeBtn.disabled = true;
  try {
    const res = await fetch(`/api/visitors/${encodeURIComponent(currentVisitorId)}/revoke`, {
      method: 'POST',
    });
    if (res.ok) {
      returningBanner.classList.add('hidden');
      showStatus('Your previous photos have been removed from the public display.', 'success');
    }
  } catch {
    showStatus('Could not remove previous photos. Please try again.', 'error');
  } finally {
    revokeBtn.disabled = false;
  }
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearStatus();

  const name = nameInput.value.trim();
  if (name.length < 2) {
    showStatus('Please enter your name (at least 2 characters).', 'error');
    nameInput.focus();
    return;
  }

  if (selectedFiles.length === 0) {
    showStatus('Please select at least one photo to upload.', 'error');
    return;
  }

  if (!consentCheckbox.checked) {
    showStatus('Please confirm public display consent before uploading.', 'error');
    return;
  }

  const formData = new FormData();
  formData.append('name', name);
  formData.append('passcode', passcodeInput.value.trim());
  formData.append('consent', 'true');
  selectedFiles.forEach((file) => formData.append('photos', file));

  submitBtn.disabled = true;
  submitBtn.textContent = 'Uploading...';

  try {
    const res = await fetch('/api/upload', {
      method: 'POST',
      body: formData,
    });
    const payload = await res.json();

    if (!res.ok) {
      showStatus(payload.error || 'Upload failed. Please check your files.', 'error');
      return;
    }

    showStatus(payload.message, 'success');
    selectedFiles = [];
    renderPreviews();
    lookupVisitor();
  } catch {
    showStatus('Network error while uploading. Please try again.', 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Upload & Play on Display';
  }
});

loadConfig();
