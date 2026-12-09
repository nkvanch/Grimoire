// ============================================================================
// FILE: src/components/QrScannerModal.tsx
// Generic 7-character room-code QR scanner for the live-session join flow.
// Only validates the code SHAPE (7 alphanumeric chars) — callers decide what
// to do with it.
// ============================================================================
import { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { Pressable } from './AccessibleControls';
import { Modal } from './AppModal';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { roomCodeFromJpeg } from './qrFrame';
import { Colors, Radius, FontWeight } from '../theme';

// The camera's own code reader is Google's ML Kit, which reports usage to Google, so the app is built without it (app.json) and
// reads pictures itself: take one, shrink it, look for the code (qrFrame.ts), and delete the files. Null when there is none.
// shortcut: pictures are the camera's full size; if scans feel slow on a phone, set CameraView's pictureSize to a small one.
async function readPicture(camera: CameraView | null): Promise<string | null> {
  if (!camera) return null;
  const files: string[] = [];
  try {
    const shot = await camera.takePictureAsync({ skipProcessing: true, shutterSound: false });
    files.push(shot.uri);
    const ctx = ImageManipulator.manipulate(shot.uri);
    ctx.resize(shot.width >= shot.height ? { width: 800 } : { height: 800 });
    const small = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
    files.push(small.uri);
    return small.base64 ? roomCodeFromJpeg(small.base64) : null;
  } catch {
    return null;   // the camera closing mid-picture, or a frame that would not decode: try the next one
  } finally {
    if (Platform.OS !== 'web') for (const f of files) void FileSystem.deleteAsync(f, { idempotent: true }).catch(() => {});
  }
}

export function QrScannerModal({
  visible, onScan, onClose, hint = "Point at the DM's QR code",
}: { visible: boolean; onScan: (code: string) => void; onClose: () => void; hint?: string }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [ready, setReady] = useState(false);
  const camera = useRef<CameraView>(null);
  const onScanRef = useRef(onScan);
  useEffect(() => { onScanRef.current = onScan; }, [onScan]);

  useEffect(() => {
    if (visible && !permission?.granted) void requestPermission();
    if (!visible) { setScanned(false); setReady(false); }
  }, [visible, permission?.granted, requestPermission]);

  // One picture after another until a room code is found or the scanner closes.
  useEffect(() => {
    if (!visible || !permission?.granted || !ready || scanned) return;
    let stopped = false;
    void (async () => {
      while (!stopped) {
        const code = await readPicture(camera.current);
        if (stopped) return;
        if (code) { setScanned(true); onScanRef.current(code); return; }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    })();
    return () => { stopped = true; };
  }, [visible, permission?.granted, ready, scanned]);

  if (!visible) return null;
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={s.container}>
        {!permission?.granted ? (
          <View style={s.center}>
            <Text style={s.permTxt}>Camera permission required to scan QR codes.</Text>
            <Pressable style={s.permBtn} onPress={() => { void requestPermission(); }}>
              <Text style={s.permBtnTxt}>Grant Permission</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <CameraView ref={camera} style={s.camera} facing="back" animateShutter={false}
              onCameraReady={() => setReady(true)} />
            <View style={s.overlay}>
              <View style={s.frame} />
              <Text style={s.hint}>{hint}</Text>
            </View>
          </>
        )}
        <Pressable style={s.closeBtn} onPress={onClose} testID="qr-scanner-cancel">
          <Text style={s.closeTxt}>✕ Cancel</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  camera:    { flex: 1 },
  center:    { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16 },
  permTxt:   { color: '#fff', textAlign: 'center', fontSize: 16 },
  permBtn:   { backgroundColor: Colors.gold, borderRadius: Radius.md, paddingHorizontal: 24, paddingVertical: 12 },
  permBtnTxt:{ color: Colors.bg, fontWeight: FontWeight.bold, fontSize: 16 },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  frame:   { width: 220, height: 220, borderWidth: 3, borderColor: Colors.gold, borderRadius: Radius.lg },
  hint:    { color: '#fff', marginTop: 20, fontSize: 14, textAlign: 'center' },
  closeBtn:{ position: 'absolute', top: 52, right: 20, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 20, padding: 12 },
  closeTxt:{ color: '#fff', fontWeight: FontWeight.bold, fontSize: 16 },
});
