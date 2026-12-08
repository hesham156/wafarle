/**
 * تصغير وضغط صور الإيصالات داخل المتصفح قبل الرفع.
 *
 * صورة من كاميرا الهاتف عادة 3–8 ميجا وأبعادها 3000–4000 بكسل، وهي أكبر بكثير
 * من أي حاجة لقراءة إيصال تحويل. نصغّرها لأطول ضلع 1600 بكسل ونعيد ترميزها JPEG،
 * فتنزل عادة لأقل من 500 كيلو بدون ما يبان فرق في قراءة الأرقام.
 *
 * أي فشل (متصفح قديم، صيغة غير مدعومة، ملف PDF) يرجّع الملف الأصلي كما هو،
 * والتحقق من النوع والحجم يظل شغّالاً بعدها.
 */
const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      // نكمل بالطريقة البديلة
    }
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}

/** يرجّع نسخة مضغوطة من الصورة، أو الملف الأصلي لو الضغط مش هيفيد */
export async function compressImageFile(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;

  const source = await loadBitmap(file);
  if (!source) return file;

  const width = 'width' in source ? source.width : 0;
  const height = 'height' in source ? source.height : 0;
  if (!width || !height) return file;

  const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  // خلفية بيضاء: لو الصورة PNG بخلفية شفافة لا تطلع سودة بعد تحويلها JPEG
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(source as CanvasImageSource, 0, 0, targetW, targetH);
  if ('close' in source && typeof source.close === 'function') source.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
  if (!blob || blob.size >= file.size) return file;

  const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
  return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
}
