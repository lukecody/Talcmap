// The tool registry. A tool is what the pointer does on the board: select and move, place a unit,
// draw a line, measure. Tools are registered by features; the toolbar, the keyboard shortcuts and
// the command palette pick them up from here.

import { signal } from '@preact/signals';
import type { ComponentType } from 'preact';
import { registerCommand } from '../app/commands.js';
import type { BoardPointer } from '../map/gestures.js';
import type { RenderContext } from '../overlay/index.js';
import { canEdit, pin, selection, toolId } from '../state/ui.js';

export type { BoardPointer } from '../map/gestures.js';

/** One tool. Every handler is optional. */
export interface Tool {
  /** Unique id: `select`, `unit`, `phase-line`. */
  id: string;
  /** Name shown in the tooltip and the command palette. */
  label: string;
  /** Icon name. */
  icon: string;
  /** Single-key shortcut, for example `V`. */
  shortcut?: string;
  /** Position in the toolbar, low first. */
  order?: number;
  /** CSS cursor over the board while the tool is active. */
  cursor?: string;
  /** One line telling the user what to do, shown while the tool is active. */
  hint?: string;
  /** True when choosing the tool should clear the selection (tools that place new things). */
  clearsSelection?: boolean;
  /** Called when the tool becomes active. */
  onActivate?(): void;
  /** Called when another tool takes over. Drop any work in progress. */
  onDeactivate?(): void;
  /** A press on the board. Return `capture` to take the drag; otherwise the drag pans the map. */
  onDown?(pointer: BoardPointer): 'capture' | 'pan' | void;
  /** The captured drag moved. */
  onDrag?(pointer: BoardPointer): void;
  /** The captured drag ended. */
  onUp?(pointer: BoardPointer): void;
  /** The captured drag was taken away. Undo any preview. */
  onCancel?(): void;
  /** The pointer moved over the board with nothing pressed. */
  onHover?(pointer: BoardPointer): void;
  /** A double click or double tap. */
  onDoubleClick?(pointer: BoardPointer): void;
  /** A key was pressed outside any field. Return true when the tool handled it. */
  onKey?(event: KeyboardEvent): boolean;
  /** SVG markup for work in progress (a line being drawn), in board pixels. Read signals freely. */
  draft?(ctx: RenderContext): string;
  /** Extra controls shown beside the hint (ink colours, a Finish button). */
  Options?: ComponentType;
  /** A panel shown in place of the inspector while the tool is active (the unit builder). */
  Panel?: ComponentType;
  /** False while the panel should be out of the way. Read signals freely. Always open when absent. */
  panelOpen?(): boolean;
}

const table = new Map<string, Tool>();

/** Bumped whenever a tool is registered, so the toolbar can re-render. */
export const toolsVersion = signal(0);

/** Adds a tool, or replaces the one with the same id, and gives it a command (`tool.<id>`). */
export function registerTool(tool: Tool): void {
  table.set(tool.id, tool);
  toolsVersion.value++;
  const cmd = {
    id: `tool.${tool.id}`,
    title: tool.label,
    group: 'Tools',
    icon: tool.icon,
    when: canEdit,
    run: () => setTool(tool.id),
  };
  registerCommand(tool.shortcut ? { ...cmd, shortcut: tool.shortcut } : cmd);
}

/** Every tool, in toolbar order. */
export function tools(): Tool[] {
  return [...table.values()].sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}

/** The tool with an id, or undefined. */
export function tool(id: string): Tool | undefined {
  return table.get(id);
}

/** The active tool. Falls back to `select` if the active id is not registered. */
export function activeTool(): Tool | undefined {
  return table.get(toolId.value) ?? table.get('select');
}

/** Makes a tool the active one. */
export function setTool(id: string): void {
  const next = table.get(id);
  if (!next) return;
  const previous = table.get(toolId.peek());
  if (previous && previous !== next) previous.onDeactivate?.();
  if (next.clearsSelection) selection.value = [];
  pin.value = null;
  toolId.value = id;
  if (previous !== next) next.onActivate?.();
}
