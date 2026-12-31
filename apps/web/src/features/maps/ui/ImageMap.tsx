import { newPresetBoard } from '../../talcs/presets.js';
import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { isImageBasemap } from '@talcmap/core';
import type { Bounds, ImageBasemap } from '@talcmap/core';
import { addAndShow } from '../../../app/session.js';
import { registerBasemapProvider } from '../../../map/basemaps.js';
import { LAT_LON } from '../../../map/formatters.js';
import { DialogHeader } from '../../../ui/index.js';
import { changeMap } from '../actions.js';

type PictureMap = ImageBasemap & { calibrated?: boolean };

const MAX_BYTES = 8 * 1024 * 1024;

/** Restrict imported boards to embedded pictures so opening one cannot contact a remote host. */
export function imageBounds(map: ImageBasemap): Bounds {
  const [[w, n], [right, top], [e, s], [left, bottom]] = map.corners;
  if (
    right !== e ||
    left !== w ||
    top !== n ||
    bottom !== s ||
    w >= e ||
    n <= s ||
    n > 85 ||
    s < -85 ||
    e - w > 180 ||
    !/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(map.src)
  ) {
    throw new Error('Use an embedded north-up picture with valid corners.');
  }
  return [w, s, e, n];
}

registerBasemapProvider({
  kind: 'image',
  name: 'Picture',
  open(map) {
    if (!isImageBasemap(map)) throw new Error('Expected a picture.');
    const bounds = imageBounds(map);
    // Earlier boards used a nominal width for pictures with no corner references.
    const nominal =
      bounds[0] === 0 &&
      bounds[1] === 0 &&
      bounds[2] === 0.09 &&
      bounds[3] === (0.09 * (map.height ?? 1)) / (map.width ?? 1);
    const calibrated = (map as PictureMap).calibrated ?? !nominal;
    return {
      name: map.name || 'Picture',
      bounds,
      maxZoom: 22,
      attribution: '',
      formatter: calibrated ? 'latlon' : 'picture-local',
      style: {
        version: 8,
        sources: { sheet: { type: 'image', url: map.src, coordinates: map.corners } },
        layers: [
          { id: 'paper', type: 'background', paint: { 'background-color': '#eceef1' } },
          { id: 'sheet', type: 'raster', source: 'sheet', paint: { 'raster-fade-duration': 0 } },
        ],
      },
      snapshot: () => ({
        kind: 'image',
        src: map.src,
        width: map.width || 1,
        height: map.height || 1,
        bounds,
      }),
    };
  },
});

async function loadPicture(
  file: File,
): Promise<Pick<ImageBasemap, 'src' | 'name' | 'width' | 'height'>> {
  if (file.size > MAX_BYTES || !/^image\/(png|jpeg|webp)$/.test(file.type))
    throw new Error('Choose a PNG, JPEG or WebP up to 8 MB.');
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Could not decode the picture.'));
    reader.onerror = () => reject(new Error('Could not read the picture.'));
    reader.readAsDataURL(file);
  });
  const picture = new Image();
  picture.src = src;
  await picture.decode();
  const { naturalWidth: width, naturalHeight: height } = picture;
  if (Math.max(width, height) > 8192 || width * height > 24000000)
    throw new Error('Resize the picture to at most 24 megapixels and 8192 pixels per side.');
  return { src, width, height, name: file.name };
}

/** Calibrate a north-up sheet using two corners, or give a fictional map a nominal width. */
export function ImageMapDialog({
  close,
  replace = false,
}: {
  close: () => void;
  replace?: boolean;
}): JSX.Element {
  const [file, setFile] = useState<File>();
  const [nw, setNW] = useState('');
  const [se, setSE] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(): Promise<void> {
    if (!file || busy) return;
    setBusy(true);
    try {
      const picture = await loadPicture(file);
      const calibrated = !!(nw.trim() || se.trim());
      const a = calibrated
        ? LAT_LON.parse(nw)
        : ([0, (0.09 * (picture.height ?? 1)) / (picture.width ?? 1)] as const);
      const b = calibrated ? LAT_LON.parse(se) : ([0.09, 0] as const);
      if (!a || !b)
        throw new Error('Enter both corners as latitude, longitude in decimal degrees.');
      const [w, n] = a,
        [e, s] = b;
      const map: PictureMap = {
        calibrated,
        kind: 'image',
        ...picture,
        corners: [
          [w, n],
          [e, n],
          [e, s],
          [w, s],
        ],
      };
      imageBounds(map);
      if (replace) changeMap(map);
      else
        await addAndShow(
          newPresetBoard({
            basemap: map,
            title: file.name.replace(/\.[^.]+$/, '') || 'Picture',
          }),
        );
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the picture.');
      setBusy(false);
    }
  }
  return (
    <>
      <DialogHeader title="Picture map" close={close} />
      <div class="k-db">
        <label class="k-f">
          <span class="k-flab">North-up picture · up to 8 MB</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => setFile(e.currentTarget.files?.[0])}
          />
        </label>
        <p class="k-note">
          Enter the corners in decimal degrees. Leave both blank for fictional ground about 10 km
          wide.
        </p>
        <label class="k-f">
          <span class="k-flab">Top left · latitude, longitude</span>
          <input
            class="k-in"
            placeholder="51.55, -0.20"
            value={nw}
            onInput={(e) => setNW(e.currentTarget.value)}
          />
        </label>
        <label class="k-f">
          <span class="k-flab">Bottom right · latitude, longitude</span>
          <input
            class="k-in"
            placeholder="51.45, -0.05"
            value={se}
            onInput={(e) => setSE(e.currentTarget.value)}
          />
        </label>
        {error && <p role="alert">{error}</p>}
      </div>
      <div class="k-df">
        <span class="k-push" />
        <button class="k-btn primary" disabled={!file || busy} onClick={() => void submit()}>
          {busy ? 'Opening…' : 'Use picture'}
        </button>
      </div>
    </>
  );
}
