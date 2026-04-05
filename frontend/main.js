import axios from 'axios';

// State management
let uploadedFileId = null;
let signatureDataUrl = null;
let isDrawing = false;
let lastX = 0;
let lastY = 0;

// DOM Elements
const pdfFileInput = document.getElementById('pdfFile');
const dropZone = document.getElementById('dropZone');
const fileInfo = document.getElementById('fileInfo');
const canvas = document.getElementById('signatureCanvas');
const ctx = canvas.getContext('2d');
const clearBtn = document.getElementById('clearBtn');
const confirmSignBtn = document.getElementById('confirmSignBtn');
const signBtn = document.getElementById('signBtn');
const alertContainer = document.getElementById('alertContainer');
const apiUrlInput = document.getElementById('apiUrl');
const apiKeyInput = document.getElementById('apiKey');

// Steps
const step1 = document.getElementById('step1');
const step2 = document.getElementById('step2');
const step3 = document.getElementById('step3');
const step4 = document.getElementById('step4');

// Canvas setup
ctx.strokeStyle = '#000';
ctx.lineWidth = 2;
ctx.lineCap = 'round';
ctx.lineJoin = 'round';

// API Helper
const getApiConfig = () => ({
  baseURL: apiUrlInput.value.trim(),
  headers: {
    'X-API-Key': apiKeyInput.value.trim()
  }
});

// Alert functions
function showAlert(message, type = 'success') {
  const alert = document.createElement('div');
  alert.className = `alert alert-${type}`;
  alert.textContent = message;
  alertContainer.innerHTML = '';
  alertContainer.appendChild(alert);
  
  setTimeout(() => {
    alert.remove();
  }, 5000);
}

function clearAlert() {
  alertContainer.innerHTML = '';
}

// File upload handlers
dropZone.addEventListener('click', () => {
  pdfFileInput.click();
});

dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.style.borderColor = '#667eea';
  dropZone.style.background = '#f0f0f0';
});

dropZone.addEventListener('dragleave', () => {
  dropZone.style.borderColor = '#ddd';
  dropZone.style.background = '';
});

dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.style.borderColor = '#ddd';
  dropZone.style.background = '';
  
  const files = e.dataTransfer.files;
  if (files.length > 0 && files[0].type === 'application/pdf') {
    pdfFileInput.files = files;
    handleFileSelect(files[0]);
  } else {
    showAlert('Harap upload file PDF yang valid', 'error');
  }
});

pdfFileInput.addEventListener('change', (e) => {
  if (e.target.files.length > 0) {
    handleFileSelect(e.target.files[0]);
  }
});

async function handleFileSelect(file) {
  if (file.size > 10 * 1024 * 1024) {
    showAlert('Ukuran file terlalu besar. Maksimal 10MB', 'error');
    return;
  }

  try {
    showAlert('Mengupload file...', 'success');
    
    const formData = new FormData();
    formData.append('pdf', file);

    const config = getApiConfig();
    const response = await axios.post('/api/upload', formData, {
      ...config,
      headers: {
        ...config.headers,
        'Content-Type': 'multipart/form-data'
      }
    });

    if (response.data.success) {
      uploadedFileId = response.data.data.fileId;
      
      fileInfo.innerHTML = `
        <strong>✓ File berhasil diupload:</strong><br>
        📄 ${response.data.data.originalName}<br>
        📦 ${(response.data.data.size / 1024).toFixed(2)} KB
      `;
      fileInfo.classList.remove('hidden');
      dropZone.classList.add('active');
      
      // Activate step 2
      step2.classList.add('active');
      
      showAlert('File berhasil diupload! Silakan buat tanda tangan.', 'success');
    }
  } catch (error) {
    console.error('Upload error:', error);
    showAlert(error.response?.data?.message || 'Gagal mengupload file', 'error');
  }
}

// Signature canvas handlers
function startDrawing(e) {
  isDrawing = true;
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  
  if (e.type.includes('touch')) {
    lastX = (e.touches[0].clientX - rect.left) * scaleX;
    lastY = (e.touches[0].clientY - rect.top) * scaleY;
  } else {
    lastX = (e.clientX - rect.left) * scaleX;
    lastY = (e.clientY - rect.top) * scaleY;
  }
}

function draw(e) {
  if (!isDrawing) return;
  
  e.preventDefault();
  
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  
  let currentX, currentY;
  
  if (e.type.includes('touch')) {
    currentX = (e.touches[0].clientX - rect.left) * scaleX;
    currentY = (e.touches[0].clientY - rect.top) * scaleY;
  } else {
    currentX = (e.clientX - rect.left) * scaleX;
    currentY = (e.clientY - rect.top) * scaleY;
  }
  
  ctx.beginPath();
  ctx.moveTo(lastX, lastY);
  ctx.lineTo(currentX, currentY);
  ctx.stroke();
  
  lastX = currentX;
  lastY = currentY;
  
  // Enable confirm button
  confirmSignBtn.disabled = false;
}

function stopDrawing() {
  isDrawing = false;
}

// Mouse events
canvas.addEventListener('mousedown', startDrawing);
canvas.addEventListener('mousemove', draw);
canvas.addEventListener('mouseup', stopDrawing);
canvas.addEventListener('mouseout', stopDrawing);

// Touch events
canvas.addEventListener('touchstart', startDrawing);
canvas.addEventListener('touchmove', draw);
canvas.addEventListener('touchend', stopDrawing);

// Clear signature
clearBtn.addEventListener('click', () => {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  confirmSignBtn.disabled = true;
  signatureDataUrl = null;
  signBtn.disabled = true;
  step3.classList.remove('active');
  step4.classList.remove('active');
});

// Confirm signature
confirmSignBtn.addEventListener('click', () => {
  signatureDataUrl = canvas.toDataURL('image/png');
  step3.classList.add('active');
  step4.classList.add('active');
  signBtn.disabled = false;
  showAlert('Tanda tangan berhasil dibuat! Silakan atur posisi dan klik tandatangani.', 'success');
});

// Sign PDF
signBtn.addEventListener('click', async () => {
  if (!uploadedFileId || !signatureDataUrl) {
    showAlert('Harap upload PDF dan buat tanda tangan terlebih dahulu', 'error');
    return;
  }

  const x = parseInt(document.getElementById('posX').value) || 50;
  const y = parseInt(document.getElementById('posY').value) || 50;
  const width = parseInt(document.getElementById('width').value) || 200;
  const height = parseInt(document.getElementById('height').value) || 100;
  const page = parseInt(document.getElementById('pageNum').value) || 0;

  try {
    signBtn.disabled = true;
    signBtn.innerHTML = '<span class="loading"></span> Menandatangani...';
    
    const config = getApiConfig();
    const response = await axios.post('/api/sign', {
      fileId: uploadedFileId,
      signatureData: signatureDataUrl,
      x,
      y,
      width,
      height,
      page
    }, config);

    if (response.data.success) {
      showAlert('PDF berhasil ditandatangani!', 'success');
      
      // Download file
      const downloadConfig = getApiConfig();
      const downloadResponse = await axios.get(
        `/api/download/${response.data.data.filename}`,
        {
          ...downloadConfig,
          responseType: 'blob'
        }
      );
      
      const url = window.URL.createObjectURL(new Blob([downloadResponse.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', response.data.data.filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      
      showAlert('PDF berhasil didownload!', 'success');
      
      // Reset
      setTimeout(() => {
        resetApp();
      }, 2000);
    }
  } catch (error) {
    console.error('Sign error:', error);
    showAlert(error.response?.data?.message || 'Gagal menandatangani PDF', 'error');
  } finally {
    signBtn.disabled = false;
    signBtn.innerHTML = '✍️ Tandatangani & Download PDF';
  }
});

function resetApp() {
  pdfFileInput.value = '';
  fileInfo.innerHTML = '';
  fileInfo.classList.add('hidden');
  dropZone.classList.remove('active');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  uploadedFileId = null;
  signatureDataUrl = null;
  confirmSignBtn.disabled = true;
  signBtn.disabled = true;
  
  step1.classList.add('active');
  step2.classList.remove('active');
  step3.classList.remove('active');
  step4.classList.remove('active');
  
  clearAlert();
}

// Test API connection on load
window.addEventListener('load', async () => {
  try {
    const config = getApiConfig();
    const response = await axios.get('/api/health', config);
    if (response.data.success) {
      console.log('✓ Koneksi ke API berhasil');
    }
  } catch (error) {
    console.error('✗ Koneksi ke API gagal:', error);
    showAlert('Tidak dapat terhubung ke API. Periksa konfigurasi.', 'error');
  }
});