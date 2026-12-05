require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB limit
  fileFilter: (req, file, cb) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Faqat PNG, JPG va WebP formatlari qo‘llab-quvvatlanadi.'));
    }
  }
});

// Check API status endpoint
app.get('/api/status', (req, res) => {
  const hasCloudApi = Boolean(
    process.env.REMOVE_BG_API_KEY &&
    process.env.REMOVE_BG_API_KEY !== 'your_remove_bg_api_key_here' &&
    process.env.REMOVE_BG_API_KEY.trim().length > 5
  );
  res.json({
    status: 'online',
    cloudApiConfigured: hasCloudApi,
    engine: hasCloudApi ? 'cloud-hybrid' : 'client-neural-ai'
  });
});

// Secure proxy endpoint for Cloud AI Background Removal (keeps API key strictly on server)
app.post('/api/remove-bg', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Rasm yuklanmadi.' });
    }

    const apiKey = process.env.REMOVE_BG_API_KEY;
    if (!apiKey || apiKey === 'your_remove_bg_api_key_here' || apiKey.trim().length < 6) {
      return res.status(501).json({
        error: 'Cloud API kaliti sozlanmagan. Brauzer ichidagi AI dvigateli ishlatilmoqda.',
        fallbackToClientAI: true
      });
    }

    const formData = new FormData();
    const blob = new Blob([req.file.buffer], { type: req.file.mimetype });
    formData.append('image_file', blob, req.file.originalname);
    formData.append('size', 'auto');

    const response = await fetch('https://api.remove.bg/v1.0/removebg', {
      method: 'POST',
      headers: {
        'X-Api-Key': apiKey
      },
      body: formData
    });

    if (!response.ok) {
      const errText = await response.text();
      return res.status(response.status).json({
        error: 'Cloud AI API xatoligi: ' + errText,
        fallbackToClientAI: true
      });
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    res.setHeader('Content-Type', 'image/png');
    res.send(buffer);
  } catch (err) {
    console.error('Remove BG Server Error:', err);
    res.status(500).json({
      error: err.message || 'Server xatoligi yuz berdi',
      fallbackToClientAI: true
    });
  }
});

// Fallback to index.html
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

app.listen(PORT, () => {
  console.log(`=================================================`);
  console.log(`🚀 ClearCut AI serveri ishga tushdi: http://localhost:${PORT}`);
  console.log(`🔒 API kalitlari xavfsiz server muhitida himoyalangan`);
  console.log(`=================================================`);
});
