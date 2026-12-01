import { getVisitorId } from './visitorService';

const VALID_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];
const MAX_INPUT_FILE_BYTES = 15 * 1024 * 1024;
const TARGET_DIRECT_JSON_DATA_URL_LEN = 3_200_000; // safely below Vercel's 4.5MB payload limit

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.readAsDataURL(file);
  });
}

function compressImageDataUrl(dataUrl, maxDimension = 2200, quality = 0.88) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        const scale = Math.min(maxDimension / width, maxDimension / height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/webp', quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Validates, prepares, and uploads a customer custom artwork image directly to MongoDB.
 * Returns { imageUrl, assetId, fileName, fallbackDataUrl }.
 */
export async function uploadCustomerImageToMongo(file, { productType = '' } = {}) {
  if (!file) {
    throw new Error('No image file selected.');
  }
  if (!VALID_IMAGE_TYPES.includes(file.type)) {
    throw new Error('Please upload a valid JPG, PNG, or WebP image.');
  }
  if (file.size > MAX_INPUT_FILE_BYTES) {
    throw new Error('Image size exceeds 15MB limit. Please choose a smaller file.');
  }

  let dataUrl = await readFileAsDataUrl(file);
  if (typeof dataUrl === 'string' && dataUrl.length > TARGET_DIRECT_JSON_DATA_URL_LEN) {
    dataUrl = await compressImageDataUrl(dataUrl, 2200, 0.88);
    if (dataUrl.length > TARGET_DIRECT_JSON_DATA_URL_LEN) {
      dataUrl = await compressImageDataUrl(dataUrl, 1600, 0.8);
    }
  }

  try {
    const res = await fetch('/api/customer-images', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dataUrl,
        fileName: file.name,
        visitorId: getVisitorId(),
        productType
      })
    });

    if (res.ok) {
      const data = await res.json();
      return {
        imageUrl: data.imageUrl,
        assetId: data.assetId,
        fileName: data.fileName || file.name,
        savedToMongo: true
      };
    }
  } catch {
    // Fall back to local data URL if backend API is unreachable
  }

  return {
    imageUrl: dataUrl,
    assetId: '',
    fileName: file.name,
    savedToMongo: false
  };
}
