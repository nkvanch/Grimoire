// src/components/pickPicture.ts
// A picture from the device, made small enough to keep: shrunk to `maxSide` and saved as JPEG at quality 70 (PNG kept as PNG); over
// `maxBytes` it is saved again as JPEG at lower quality, and refused only when even that is too large. Any format the device reads (an
// iPhone's HEIC too) comes out as JPEG or PNG, as a data:image URI.
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { picturesOf, pictureBytes } from '../content/recordPictures';
import { Alert } from '../utils/alert';

/** A file from the photo picker comes with its size; one from the file picker does not, and is read once to know it. */
type Source = { uri: string; width?: number; height?: number; mimeType?: string };

/** The picture small enough, or null when even the smallest is too large. Fails when it cannot be read. */
export async function shrinkPicture(from: Source, maxSide: number, maxBytes: number, square = false): Promise<string | null> {
  const size =
    from.width && from.height ? { width: from.width, height: from.height } : await ImageManipulator.manipulate(from.uri).renderAsync();
  const ctx = ImageManipulator.manipulate(from.uri);
  let { width, height } = size;
  if (square && width !== height) {
    // the web picker cannot crop: an icon is the centre square
    const side = Math.min(width, height);
    ctx.crop({ originX: Math.floor((width - side) / 2), originY: Math.floor((height - side) / 2), width: side, height: side });
    width = height = side;
  }
  if (Math.max(width, height) > maxSide) ctx.resize(width >= height ? { width: maxSide } : { height: maxSide });
  const image = await ctx.renderAsync();
  const first = from.mimeType === 'image/png' ? SaveFormat.PNG : SaveFormat.JPEG;
  for (const [format, compress] of [
    [first, 0.7],
    [SaveFormat.JPEG, 0.5],
    [SaveFormat.JPEG, 0.3],
  ] as const) {
    const out = await image.saveAsync({ format, compress, base64: true });
    const uri = `data:image/${format};base64,${out.base64 ?? ''}`;
    if (out.base64 && picturesOf({ imageUri: uri }).imageUri && pictureBytes(uri) <= maxBytes) return uri;
  }
  return null;
}

/** Asks the person for a picture. Null when they cancel, or after saying why it cannot be used. */
export async function pickPicture(square: boolean, maxSide: number, maxBytes: number): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Permission needed', 'Grimoire needs photo library access to add a picture.');
    return null;
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    quality: 1,
    allowsEditing: square,
    ...(square ? { aspect: [1, 1] as [number, number] } : {}),
  });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset?.uri) return null;
  try {
    const picture = await shrinkPicture(asset, maxSide, maxBytes, square);
    if (!picture) Alert.alert('Picture too large', `Even made smaller it is over ${maxBytes / 1024} KB. Pick a simpler picture.`);
    return picture;
  } catch (e) {
    Alert.alert('Picture not read', `That picture could not be read: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}
