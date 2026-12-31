// Exchange formats share the same file picker and export commands as native board files.
// Keep the XML readers and writers out of the editor's initial bundle.
import { registerExporter, registerImporter, slug } from '../../io/registry.js';
import type { FileType } from '../../platform/index.js';
import './render.js';

const formats = [
  [
    'kml',
    'KML',
    'Google Earth placemarks, drawn shapes and symbol codes.',
    'application/vnd.google-earth.kml+xml',
    ['.kml'],
  ],
  [
    'kmz',
    'TAK overlay (.kmz)',
    'A compressed KML overlay with unit icons. Import the file in TAK or Google Earth.',
    'application/vnd.google-earth.kmz',
    ['.kmz'],
  ],
  [
    'gpx',
    'GPX',
    'Waypoints and tracks for GPS apps. Areas become closed tracks.',
    'application/gpx+xml',
    ['.gpx'],
  ],
  [
    'nvg',
    'NVG 2.0',
    'Points, lines and areas. Some symbols and modifiers may change.',
    'application/xml',
    ['.nvg'],
  ],
  [
    'milx',
    'MilX layer',
    'WGS84 layer with compatible letter codes. Unsupported marks are omitted.',
    'application/xml',
    ['.milxlyz', '.milxly'],
  ],
] as const;

export type Format = (typeof formats)[number][0];
const types: FileType[] = [];

for (const [i, [id, label, description, mime, extensions]] of formats.entries()) {
  const fileType: FileType = { description: label, mime, extensions: [...extensions] };
  if (id === 'milx') {
    types.push({ ...fileType, extensions: ['.milxly'] });
    fileType.mime = 'application/zip';
    fileType.extensions = ['.milxlyz'];
  }
  types.push(fileType);
  registerExporter({
    id,
    label,
    description: description + ' Visible talcs in this phase only.',
    icon: 'globe',
    tag: id === 'milx' || id === 'nvg' ? 'Unofficial · partial' : undefined,
    order: 50 + i,
    async run(ctx) {
      const { writeOverlay } = await import('./write.js');
      const { data, omitted } = await writeOverlay(ctx, id);
      return {
        name: slug(ctx.board.title) + extensions[0],
        type: fileType,
        data,
        message:
          label +
          ' saved' +
          (omitted ? ` · ${omitted} unsupported mark${omitted === 1 ? '' : 's'} omitted` : ''),
      };
    },
  });
}

registerImporter({
  id: 'exchange',
  label: 'Map overlay',
  types,
  async run(file) {
    const { readOverlay } = await import('./read.js');
    return readOverlay(file);
  },
});
