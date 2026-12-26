import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

export interface PickedPhoto { uri: string; mime: string }

// Le navigateur ne compresse pas les photos : on les réduit ici, sinon l'envoi serait trop lourd.
async function shrinkOnWeb(uri: string, max: number): Promise<PickedPhoto> {
  const img = new window.Image();
  img.src = uri;
  await img.decode();
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * k);
  canvas.height = Math.round(img.naturalHeight * k);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { uri: canvas.toDataURL('image/jpeg', 0.8), mime: 'image/jpeg' };
}

/** Prend ou choisit une photo. Renvoie null si la personne annule. */
export async function pickPhoto(from: 'camera' | 'library', { square = false } = {}): Promise<PickedPhoto | null> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'], quality: 0.4, ...(square ? { allowsEditing: true, aspect: [1, 1] as [number, number] } : {}),
  };
  if (from === 'camera' && Platform.OS !== 'web' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error('camera_denied');
  const res = from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const a = res.canceled ? null : res.assets[0];
  if (!a) return null;
  if (Platform.OS === 'web') {
    try { return await shrinkOnWeb(a.uri, square ? 800 : 1800); } catch { throw new Error('photo_unreadable'); }
  }
  // Le téléphone réenregistre la photo en JPEG (ou en PNG), mais mimeType donne le type d'origine,
  // par exemple HEIC : on se fie au fichier obtenu, sinon l'envoi est refusé.
  return { uri: a.uri, mime: /\.png$/i.test(a.uri) ? 'image/png' : 'image/jpeg' };
}

/** La photo en data URI, pour l'envoyer à la lecture de carte grise. */
export async function toDataUri({ uri, mime }: PickedPhoto): Promise<string> {
  if (uri.startsWith('data:')) return uri;
  const blob = await (await fetch(uri)).blob();
  const data = await new Promise<string>((ok, fail) => {
    const reader = new FileReader();
    reader.onload = () => ok(reader.result as string);
    reader.onerror = () => fail(new Error('photo_unreadable'));
    reader.readAsDataURL(blob);
  });
  return data.replace(/^data:[^;,]*/, `data:${mime}`);
}
