// Register before the Export menu is built. Load each encoder only when requested.
import { registerExporter, slug } from '../../io/registry.js';
import type { ExportContext, ExportResult } from '../../io/registry.js';

function result(
  ctx: ExportContext,
  data: Blob,
  extension: string,
  description: string,
): ExportResult {
  return {
    name: slug(ctx.board.title) + extension,
    type: { description, mime: data.type, extensions: [extension] },
    data,
    message: description + ' saved',
  };
}

registerExporter({
  id: 'pdf',
  label: 'Print to scale',
  tag: 'PDF',
  icon: 'file',
  order: 21,
  description: 'A4 landscape at 1:25,000, centred on the map. Print at actual size.',
  options: [
    { key: 'scale50', label: 'Use 1:50,000', note: 'Show twice as much ground in each direction.' },
    { key: 'a3', label: 'Use A3 paper', note: 'Keep the scale and show a larger area.' },
  ],
  async run(ctx) {
    const { printSheet } = await import('./pdf.js');
    return result(ctx, await printSheet(ctx), '.pdf', 'Map sheet');
  },
});

registerExporter({
  id: 'pptx',
  label: 'PowerPoint',
  tag: 'PPTX',
  icon: 'layers',
  order: 22,
  description:
    'A title slide and one map per phase, with editable captions. Includes the whole view.',
  async run(ctx) {
    const { presentation } = await import('./slides.js');
    return result(ctx, await presentation(ctx), '.pptx', 'Presentation');
  },
});

for (const gif of [true, false]) {
  registerExporter({
    id: gif ? 'gif' : 'video',
    label: gif ? 'Animated GIF' : 'Video',
    icon: 'play',
    order: gif ? 23 : 24,
    description: gif
      ? 'Loop through the phases with captions, three seconds each.'
      : 'Record the phases with captions in real time. Keep this tab open.',
    options: [{ key: 'slow', label: 'Six seconds per phase' }],
    async run(ctx) {
      const { animation } = await import('./animation.js');
      const blob = await animation(ctx, gif);
      const extension = gif ? '.gif' : blob.type === 'video/mp4' ? '.mp4' : '.webm';
      return result(ctx, blob, extension, gif ? 'Animated GIF' : 'Video');
    },
  });
}
