'use strict';
const { v2: cloudinary } = require('cloudinary');
const multer = require('multer');
const path = require('path');

const cloudName = process.env.CLOUDINARY_CLOUD_NAME || '';
const apiKey = process.env.CLOUDINARY_API_KEY || '';
const apiSecret = process.env.CLOUDINARY_API_SECRET || '';
const rootFolder = (process.env.CLOUDINARY_FOLDER || 'jr-security').replace(/^\/|\/$/g, '');

if (cloudName && apiKey && apiSecret) {
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
}

const sanitizeFilename = (name) =>
  String(name || 'file')
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9._-]/g, '');

const isCloudinaryConfigured = () =>
  Boolean((cloudName && apiKey && apiSecret) || process.env.CLOUDINARY_URL);

function uploadBufferToCloudinary(file, subfolder) {
  if (!isCloudinaryConfigured()) {
    return Promise.reject(
      new Error('Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in .env'),
    );
  }

  const ext = path.extname(file.originalname || '').toLowerCase();
  const base = path.basename(file.originalname || 'file', ext);
  const publicId = `${Date.now()}-${sanitizeFilename(base)}`;
  const folder = `${rootFolder}/${subfolder}`;

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        public_id: publicId,
        resource_type: 'auto',
      },
      (error, result) => {
        if (error) return reject(error);
        file.path = result.secure_url;
        file.location = result.secure_url;
        file.filename = result.public_id;
        return resolve(result);
      },
    );
    stream.end(file.buffer);
  });
}

function collectUploadedFiles(req) {
  const files = [];
  if (req.file) files.push(req.file);
  if (Array.isArray(req.files)) {
    files.push(...req.files);
  } else if (req.files && typeof req.files === 'object') {
    Object.values(req.files).forEach((list) => {
      if (Array.isArray(list)) files.push(...list);
    });
  }
  return files;
}

function wrapMulter(middleware, subfolder) {
  return (req, res, next) => {
    middleware(req, res, async (err) => {
      if (err) return next(err);
      const files = collectUploadedFiles(req);
      if (files.length === 0) return next();
      try {
        await Promise.all(files.map((file) => uploadBufferToCloudinary(file, subfolder)));
        return next();
      } catch (uploadErr) {
        return next(uploadErr);
      }
    });
  };
}

const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const VIDEO_MIME_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
const MAX_COLORS = 12;

const imageFilter = (_req, file, cb) => {
  IMAGE_MIME_TYPES.includes(file.mimetype)
    ? cb(null, true)
    : cb(new Error('Invalid file type. Allowed: JPG, PNG, WEBP, GIF'), false);
};

const productMediaFilter = (_req, file, cb) => {
  const allowed = file.fieldname === 'video' ? VIDEO_MIME_TYPES : IMAGE_MIME_TYPES;
  allowed.includes(file.mimetype)
    ? cb(null, true)
    : cb(new Error('Invalid media file type'), false);
};

const memoryStorage = multer.memoryStorage();

const rawUpload = multer({
  storage: memoryStorage,
  fileFilter: imageFilter,
  limits: { fileSize: 10 * 1024 * 1024 },
});

const upload = {
  single: (field) => wrapMulter(rawUpload.single(field), 'cms'),
  array: (field, maxCount) => wrapMulter(rawUpload.array(field, maxCount), 'cms'),
  fields: (fields) => wrapMulter(rawUpload.fields(fields), 'cms'),
};

const rawProductMedia = multer({
  storage: memoryStorage,
  fileFilter: productMediaFilter,
  limits: { fileSize: 25 * 1024 * 1024 },
}).fields([
  { name: 'images', maxCount: 10 },
  { name: 'video', maxCount: 1 },
  ...Array.from({ length: MAX_COLORS }, (_, i) => ({ name: `colorImages_${i}`, maxCount: 10 })),
]);

const uploadProductMedia = wrapMulter(rawProductMedia, 'products');

async function deleteFromCloudinary(urlOrPublicId) {
  if (!isCloudinaryConfigured() || !urlOrPublicId) return;
  let publicId = urlOrPublicId;
  if (urlOrPublicId.startsWith('http')) {
    const match = urlOrPublicId.match(/\/upload\/(?:v\d+\/)?(.+?)(?:\.[a-z0-9]+)?$/i);
    if (!match) return;
    publicId = match[1];
  }
  try {
    await cloudinary.uploader.destroy(publicId);
  } catch (err) {
    console.error('[Cloudinary Delete Error]', err.message);
  }
}

module.exports = {
  upload,
  uploadProductMedia,
  deleteFromCloudinary,
  cloudinary,
};
