import { Image as ExpoImage, type ImageRef } from 'expo-image';
import { ImageManipulator, type ImageRef as RenderedImage } from 'expo-image-manipulator';

// What to hand ImageManipulator.manipulate for a photo, with its size as the manipulator sees it.
//
// The manipulator straightens every photo first by drawing it into a canvas made in the photo's own
// pixel format. Some photos — an HDR screenshot or a 16-bit PNG — have a format iOS can't make that
// canvas in, and every crop or resize of them then fails with "Image context has been lost". Such a
// photo is decoded again through expo-image, which turns it into an ordinary 8-bit picture, and that
// copy is what gets manipulated.
// `rendered` is the photo as it is, already drawn, for a caller that only needs it saved.
export type ManipulableImage = { source: string | ImageRef; width: number; height: number; rendered: RenderedImage };

export async function manipulableImage(uri: string): Promise<ManipulableImage> {
  try {
    const probe = await ImageManipulator.manipulate(uri).renderAsync();
    return { source: uri, width: probe.width, height: probe.height, rendered: probe };
  } catch (first) {
    let decoded: ImageRef;
    try {
      decoded = await ExpoImage.loadAsync(uri);
    } catch {
      throw first;
    }
    const probe = await ImageManipulator.manipulate(decoded).renderAsync();
    return { source: decoded, width: probe.width, height: probe.height, rendered: probe };
  }
}
