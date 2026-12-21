/**
 * Lucide por nombre, y el envoltorio que le da el estilo del visor.
 *
 * Los íconos se importan uno por uno, por nombre: `lucide-react` trae unos
 * 1.500 y quedarse con los pocos que usa la tabla (`mapa.js`) es lo que
 * mantiene el paquete chico. Nada de importar el espacio de nombres entero ni
 * cargar íconos a demanda: `toth/iconos.test.mjs` lo comprueba, y comprueba que
 * esta lista sea justo la de los nombres `lucide` de la tabla, ni uno más ni
 * uno menos. Un nombre nuevo en la tabla se agrega acá, en el import y en
 * `LUCIDE`.
 */

import React from 'react';
import {
  AppWindow,
  ArrowLeft,
  ArrowLeftFromLine,
  ArrowRight,
  ArrowRightToLine,
  ArrowUpDown,
  Blend,
  Box,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsUpDown,
  Circle,
  CircleAlert,
  CircleArrowRight,
  CircleCheck,
  CircleUser,
  CircleX,
  Clipboard,
  CloudCog,
  Combine,
  Copy,
  Crosshair,
  Database,
  Download,
  Droplet,
  Ellipsis,
  Eraser,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  FlipHorizontal,
  GalleryVerticalEnd,
  Grid2x2,
  Info,
  Layers,
  Layers2,
  LayoutGrid,
  Link,
  List,
  LocateFixed,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  MousePointerClick,
  Move,
  MoveDownLeft,
  Paintbrush,
  Palette,
  PanelLeftClose,
  PanelRight,
  PanelRightClose,
  Pause,
  Pencil,
  Pentagon,
  Pin,
  Play,
  Plus,
  Power,
  RectangleHorizontal,
  Redo2,
  RefreshCcw,
  RefreshCw,
  Rotate3d,
  RotateCcw,
  RotateCw,
  Ruler,
  ScanFace,
  ScanSearch,
  ScanText,
  Search,
  Settings,
  Shapes,
  Share,
  SlidersHorizontal,
  SlidersVertical,
  Sparkles,
  Spline,
  SquareDashedMousePointer,
  Tag,
  Trash2,
  TriangleAlert,
  TriangleRight,
  Undo2,
  Upload,
  Users,
  WandSparkles,
  X,
  ZoomIn,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { COLOR_ESTADO, trazoPorTam } from './estilo.js';
import type { Estado } from './mapa.js';
import type { IconComponent } from './personalizados/base';

export const LUCIDE: Record<string, LucideIcon> = {
  AppWindow,
  ArrowLeft,
  ArrowLeftFromLine,
  ArrowRight,
  ArrowRightToLine,
  ArrowUpDown,
  Blend,
  Box,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsUpDown,
  Circle,
  CircleAlert,
  CircleArrowRight,
  CircleCheck,
  CircleUser,
  CircleX,
  Clipboard,
  CloudCog,
  Combine,
  Copy,
  Crosshair,
  Database,
  Download,
  Droplet,
  Ellipsis,
  Eraser,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  FlipHorizontal,
  GalleryVerticalEnd,
  Grid2x2,
  Info,
  Layers,
  Layers2,
  LayoutGrid,
  Link,
  List,
  LocateFixed,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  MousePointerClick,
  Move,
  MoveDownLeft,
  Paintbrush,
  Palette,
  PanelLeftClose,
  PanelRight,
  PanelRightClose,
  Pause,
  Pencil,
  Pentagon,
  Pin,
  Play,
  Plus,
  Power,
  RectangleHorizontal,
  Redo2,
  RefreshCcw,
  RefreshCw,
  Rotate3d,
  RotateCcw,
  RotateCw,
  Ruler,
  ScanFace,
  ScanSearch,
  ScanText,
  Search,
  Settings,
  Shapes,
  Share,
  SlidersHorizontal,
  SlidersVertical,
  Sparkles,
  Spline,
  SquareDashedMousePointer,
  Tag,
  Trash2,
  TriangleAlert,
  TriangleRight,
  Undo2,
  Upload,
  Users,
  WandSparkles,
  X,
  ZoomIn,
};

/**
 * Un ícono de Lucide con el estilo del visor: el trazo de `trazoPorTam`, el
 * tamaño de la tabla (`tam` de ancho y `alto` de alto, o `tam` si no hay
 * `alto`) y, si es de estado, el color de su variable del tema.
 *
 * El glifo es de la cuadrícula de 24: en un espacio que no es cuadrado el SVG
 * lo centra sin deformarlo. En un espacio pequeño y no cuadrado esa cuadrícula
 * lo deja diminuto (el glifo trae un 25 % de margen): `caja` ([x, y, ancho,
 * alto]) recorta el viewBox a su tinta y el glifo llena el espacio; el espacio
 * (`width` y `height`) no cambia. Lo que pase el llamador (`className`,
 * `width`, `height`, `viewBox`, `aria-*`…) va al final y manda.
 *
 * Lanza si `nombre` no está en `LUCIDE`: mejor que falle al armar los
 * reemplazos que dejar un componente `undefined` para cuando alguien lo dibuje.
 */
export function iconoLucide(
  nombre: string,
  tam: number,
  estado?: Estado,
  alto?: number,
  caja?: readonly [number, number, number, number]
): IconComponent {
  const Glifo = LUCIDE[nombre];
  if (!Glifo) {
    throw new Error(`toth-iconos: "${nombre}" no está en LUCIDE (src/lucide.tsx)`);
  }

  const Icono: IconComponent = props => (
    <Glifo
      width={tam}
      height={alto ?? tam}
      strokeWidth={trazoPorTam(tam)}
      {...(caja ? { viewBox: caja.join(' ') } : {})}
      {...(estado ? { color: COLOR_ESTADO[estado] } : {})}
      {...props}
    />
  );
  Icono.displayName = `Lucide(${nombre})`;
  return Icono;
}
