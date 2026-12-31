// The Training Area's fictional grid: eight-figure references such as `4521 3337`. Pure.

import { inTrainingArea, trainingAreaFromGridRef, trainingAreaGridRef } from '@talcmap/core';
import type { GridFigures } from '@talcmap/core';
import { registerCoordinateFormatter } from '../../map/formatters.js';

registerCoordinateFormatter({
  id: 'training-area',
  name: 'Grid reference',
  prefix: 'Grid',
  blank: '···· ····',
  format(position, precision = 8) {
    if (!inTrainingArea(position)) return '···· ····';
    const figures: GridFigures = precision === 4 || precision === 6 ? precision : 8;
    return trainingAreaGridRef(position, figures);
  },
  parse: (text) => trainingAreaFromGridRef(text),
});
