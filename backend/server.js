const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const path = require('path');
const fs = require('fs').promises;
const { PDFDocument, rgb } = require('pdf-lib');
const { v4: uuidv4 } = require('uuid');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware keamanan
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 menit
  max: 100 // maksimal 100 request per IP
});
app.use('/api/', limiter);

// Direktori untuk menyimpan file
const UPLOAD_DIR = process.env.UPLOAD_DIR || './uploads';
const SIGNED_DIR = process.env.SIGNED_DIR || './signed';

// Buat direktori jika belum ada
const initDirectories = async () => {
  try {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.mkdir(SIGNED_DIR, { recursive: true });
    console.log('Direktori berhasil dibuat');
  } catch (error) {
    console.error('Error membuat direktori:', error);
  }
};

// Konfigurasi multer untuk upload file
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${uuidv4()}-${Date.now()}.pdf`;
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE) || 10 * 1024 * 1024 // 10MB
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Hanya file PDF yang diperbolehkan!'));
    }
  }
});

// Middleware untuk validasi API Key
const validateApiKey = (req, res, next) => {
  const apiKey = req.headers['x-api-key'];
  
  if (!apiKey || apiKey !== process.env.API_KEY) {
    return res.status(401).json({
      success: false,
      message: 'API Key tidak valid'
    });
  }
  
  next();
};

// Route: Health check
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: 'Server berjalan dengan baik',
    timestamp: new Date().toISOString()
  });
});

// Route: Upload PDF
app.post('/api/upload', validateApiKey, upload.single('pdf'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'File PDF tidak ditemukan'
      });
    }

    res.json({
      success: true,
      message: 'File berhasil diupload',
      data: {
        fileId: path.parse(req.file.filename).name,
        filename: req.file.filename,
        originalName: req.file.originalname,
        size: req.file.size,
        uploadedAt: new Date().toISOString()
      }
    });
  } catch (error) {
    console.error('Error upload:', error);
    res.status(500).json({
      success: false,
      message: 'Gagal mengupload file',
      error: error.message
    });
  }
});

// Route: Tambah tanda tangan ke PDF
app.post('/api/sign', validateApiKey, async (req, res) => {
  try {
    const { fileId, signatureData, x, y, width, height, page } = req.body;

    if (!fileId || !signatureData) {
      return res.status(400).json({
        success: false,
        message: 'fileId dan signatureData wajib diisi'
      });
    }

    // Cari file PDF yang sudah diupload
    const files = await fs.readdir(UPLOAD_DIR);
    const pdfFile = files.find(f => f.includes(fileId));

    if (!pdfFile) {
      return res.status(404).json({
        success: false,
        message: 'File PDF tidak ditemukan'
      });
    }

    const pdfPath = path.join(UPLOAD_DIR, pdfFile);
    const pdfBytes = await fs.readFile(pdfPath);
    const pdfDoc = await PDFDocument.load(pdfBytes);

    // Ambil halaman (default halaman pertama)
    const pageIndex = page !== undefined ? page : 0;
    const pages = pdfDoc.getPages();
    
    if (pageIndex >= pages.length) {
      return res.status(400).json({
        success: false,
        message: 'Nomor halaman tidak valid'
      });
    }

    const targetPage = pages[pageIndex];
    const { width: pageWidth, height: pageHeight } = targetPage.getSize();

    // Convert base64 signature ke image
    const signatureImageBytes = Buffer.from(
      signatureData.replace(/^data:image\/png;base64,/, ''),
      'base64'
    );
    const signatureImage = await pdfDoc.embedPng(signatureImageBytes);

    // Posisi dan ukuran tanda tangan
    const sigX = x !== undefined ? x : 50;
    const sigY = y !== undefined ? y : 50;
    const sigWidth = width !== undefined ? width : 200;
    const sigHeight = height !== undefined ? height : 100;

    // Tambahkan tanda tangan ke halaman
    targetPage.drawImage(signatureImage, {
      x: sigX,
      y: pageHeight - sigY - sigHeight, // PDF koordinat dari bawah
      width: sigWidth,
      height: sigHeight,
    });

    // Tambahkan timestamp
    const timestamp = new Date().toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta'
    });
    
    targetPage.drawText(`Ditandatangani: ${timestamp}`, {
      x: sigX,
      y: pageHeight - sigY - sigHeight - 15,
      size: 8,
      color: rgb(0.5, 0.5, 0.5)
    });

    // Simpan PDF yang sudah ditandatangani
    const signedPdfBytes = await pdfDoc.save();
    const signedFilename = `signed-${uuidv4()}-${Date.now()}.pdf`;
    const signedPath = path.join(SIGNED_DIR, signedFilename);
    
    await fs.writeFile(signedPath, signedPdfBytes);

    // Hapus file upload asli (optional, untuk hemat storage)
    await fs.unlink(pdfPath);

    res.json({
      success: true,
      message: 'PDF berhasil ditandatangani',
      data: {
        signedFileId: path.parse(signedFilename).name,
        filename: signedFilename,
        signedAt: new Date().toISOString(),
        downloadUrl: `/api/download/${signedFilename}`
      }
    });
  } catch (error) {
    console.error('Error signing:', error);
    res.status(500).json({
      success: false,
      message: 'Gagal menandatangani PDF',
      error: error.message
    });
  }
});

// Route: Download PDF yang sudah ditandatangani
app.get('/api/download/:filename', validateApiKey, async (req, res) => {
  try {
    const { filename } = req.params;
    const filePath = path.join(SIGNED_DIR, filename);

    // Cek apakah file ada
    try {
      await fs.access(filePath);
    } catch {
      return res.status(404).json({
        success: false,
        message: 'File tidak ditemukan'
      });
    }

    res.download(filePath, filename, (err) => {
      if (err) {
        console.error('Error download:', err);
        res.status(500).json({
          success: false,
          message: 'Gagal mendownload file'
        });
      }
    });
  } catch (error) {
    console.error('Error download:', error);
    res.status(500).json({
      success: false,
      message: 'Gagal mendownload file',
      error: error.message
    });
  }
});

// Route: Get file as base64 (untuk mobile app)
app.get('/api/download-base64/:filename', validateApiKey, async (req, res) => {
  try {
    const { filename } = req.params;
    const filePath = path.join(SIGNED_DIR, filename);

    try {
      await fs.access(filePath);
    } catch {
      return res.status(404).json({
        success: false,
        message: 'File tidak ditemukan'
      });
    }

    const fileBuffer = await fs.readFile(filePath);
    const base64Data = fileBuffer.toString('base64');

    res.json({
      success: true,
      data: {
        filename: filename,
        base64: base64Data,
        mimeType: 'application/pdf'
      }
    });
  } catch (error) {
    console.error('Error download base64:', error);
    res.status(500).json({
      success: false,
      message: 'Gagal mengambil file',
      error: error.message
    });
  }
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    success: false,
    message: 'Terjadi kesalahan pada server',
    error: err.message
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Endpoint tidak ditemukan'
  });
});

// Start server
const startServer = async () => {
  await initDirectories();
  
  app.listen(PORT, () => {
    console.log(`
╔════════════════════════════════════════╗
║   PDF Signature API Server Running    ║
╠════════════════════════════════════════╣
║  Port: ${PORT}                           ║
║  Environment: ${process.env.NODE_ENV || 'development'}              ║
╚════════════════════════════════════════╝
    `);
  });
};

startServer();