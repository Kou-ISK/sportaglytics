import { workingKeyLabel } from '../../../types/settings/workingShortcut';
import { formatShortcutLabel } from '../../../utils/platformShortcut';
import { copiedShortcutLabel } from '../../../types/settings/archivedRecordingShortcut';
import React from 'react';
import { Box } from '@mui/material';
import FiberManualRecordIcon from '@mui/icons-material/FiberManualRecord';
import type { CodeWindowButton } from '../../../types/settings/coreTypes';

import { isNativeButtonBitmap } from '../../../types/settings/nativeBitmap';
import { useNativeCodeWindowFont } from './nativeCodeWindowFont';
import { nativeCodeWindowColor } from './nativeCodeWindowAppearance';

interface CodeWindowButtonSurfaceProps {
  button: CodeWindowButton;
  displayText: string;
  hint?: string;
  scriptOutput?: string | React.ReactElement;
  scriptOutputColor?: string;
  scriptLayer?: 'front' | 'back';
  scriptTitleColor?: string;
  scriptOpacity?: number;
  scriptFill?: string;
  buttonColor: string;
  isActive?: boolean;
  isRecording?: boolean;
  isSelectedForEditing?: boolean;
  isDragging?: boolean;
  cursor?: React.CSSProperties['cursor'];
  onMouseDown?: (event: React.MouseEvent<HTMLDivElement>) => void;
  onDoubleClick?: (event: React.MouseEvent<HTMLDivElement>) => void;
  onContextMenu?: (event: React.MouseEvent<HTMLDivElement>) => void;
  onClick?: (event: React.MouseEvent<HTMLDivElement>) => void;
  children?: React.ReactNode;
}

export const CodeWindowButtonSurface = ({
  button,
  displayText,
  hint,
  scriptOutput,
  scriptOutputColor,
  scriptLayer,
  scriptTitleColor,
  scriptOpacity,
  scriptFill,
  buttonColor,
  isActive = false,
  isRecording = false,
  isSelectedForEditing = false,
  isDragging = false,
  cursor = 'pointer',
  onMouseDown,
  onDoubleClick,
  onContextMenu,
  onClick,
  children,
}: CodeWindowButtonSurfaceProps): React.ReactElement => {
  const view = button.workingAppearance;
  const align = view?.textAlign ?? button.textAlign;
  const native =
    button.type === 'native' ? button.nativeOrigin?.appearance : undefined;
  // Sportscode's Show Identifiers is a role marker, not the scripting ID.
  // Preserve only mapped source roles; do not guess from names.
  const role = button.nativeOrigin?.role;
  const wrap = view?.wrapText ?? native?.wrapText;
  const titleVisible = view?.showTitle ?? native?.showTitle ?? true;
  const marker =
    (view?.showIdentifiers ?? native?.showIdentifiers) &&
    (role === 'code' ? 'diamond' : role === 'label' ? 'circle' : undefined);
  const fill = scriptFill ?? view?.fill ?? nativeCodeWindowColor(native?.fill);
  const nativeImage = native?.image;
  const image = React.useMemo(
    () =>
      isNativeButtonBitmap(nativeImage) ? nativeImage.pngBase64 : undefined,
    [nativeImage],
  );
  // The output line is presentation only. An unbound script must not
  // masquerade as a successful calculation through a stored default.
  const outputStyle = native?.outputText;
  const outputFont = useNativeCodeWindowFont(outputStyle?.fontName);
  const output = native?.showOutput === false
    ? undefined
    : scriptOutput ?? (native?.showOutput === true && !button.scriptSource
      ? native.defaultOutput || undefined
      : undefined);
  const fontFamily = useNativeCodeWindowFont(native?.name?.fontName);
  const fontSize = view?.fontSize ?? native?.name?.fontSize ?? button.fontSize ?? 14;
  const localKey = button.hotkey ?? copiedShortcutLabel(button);
  const showHotkey = Boolean(
    button.type !== 'native' && localKey && button.showHotkey,
  );
  // Only an explicit imported Wrap Text setting changes the existing behavior.
  const overflowingNativeTitle =
    wrap === false && titleVisible;
  const shortcutLabel = button.hotkey ? formatShortcutLabel(button.hotkey, 'portable') : localKey;
  const badgeFontSize = Math.max(8, Math.round(fontSize * 0.62));
  const nativeKey = button.type === 'native';
  const badgeLabel = nativeKey
    ? workingKeyLabel(button)
    : shortcutLabel;
  const showBadge = nativeKey
    ? Boolean((button.workingShortcut?.show ?? native?.showHotkey) && badgeLabel)
    : showHotkey;
  const keyStyle = native?.hotkeyText;
  const keyFontFamily = useNativeCodeWindowFont(keyStyle?.fontName);
  const displayFontSize = keyStyle?.fontSize ?? badgeFontSize;
  const badgeLineHeight = Math.ceil(displayFontSize * 1.15);
  // Reserve the badge line if both lines fit. Custom short buttons use an
  // inline badge rather than obscuring text or changing their canvas bounds.
  const stackedBadge =
    showBadge &&
    button.height >= Math.ceil(fontSize * 1.15) + badgeLineHeight + 4;

  return (
    <Box
      data-code-window-button={button.id}
      data-code-window-recording={isRecording && isActive ? true : undefined}
      title={
        showBadge
          ? `${hint ?? displayText} (${badgeLabel})`
          : (hint ?? displayText)
      }
      onMouseDown={onMouseDown}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      onClick={onClick}
      style={
        image
          ? { backgroundImage: `url("data:image/png;base64,${image}")` }
          : undefined
      }
      sx={{
        position: 'absolute',
        ...(button.type==='inactive' && !onMouseDown && !onClick && !onDoubleClick ? {pointerEvents:'none'} : {}),
        left: button.x,
        top: button.y,
        width: button.width,
        height: button.height,
        minWidth: 0,
        px: 0.5,
        pb: stackedBadge ? `${badgeLineHeight + 2}px` : 0,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        justifyContent:
          align === 'left'
            ? 'flex-start'
            : align === 'right'
              ? 'flex-end'
              : 'center',
        fontSize: `${fontSize}px`,
        ...(fontFamily && { fontFamily }),
        fontWeight: fontFamily ? 400 : 500,
        backgroundColor: fill ?? (isActive ? buttonColor : 'transparent'),
        ...(image && {
          backgroundSize: '100% 100%',
          backgroundRepeat: 'no-repeat',
          backgroundOrigin: 'border-box',
          backgroundClip: 'border-box',
        }),
        color:
          nativeCodeWindowColor(native?.name?.color) ??
          (isActive ? button.textColor || '#fff' : buttonColor),
        border: `${view?.strokeWidth ?? native?.borderWidth ?? 1}px solid ${view?.stroke ?? nativeCodeWindowColor(native?.border) ?? buttonColor}`,
        borderRadius: `${view?.borderRadius ?? button.borderRadius ?? 4}px`,
        cursor,
        transition: isDragging || scriptFill
          ? 'none'
          : 'background-color 0.15s, box-shadow 0.15s, transform 0.15s',
        ...(overflowingNativeTitle
          ? { overflowX: 'visible', overflowY: 'clip' }
          : { overflow: 'hidden' }),
        userSelect: 'none',
        opacity: isDragging
          ? 0.8
          : isSelectedForEditing
            ? 1
            : (scriptOpacity ?? native?.opacity ?? 1),
        zIndex: isSelectedForEditing ? 10 : scriptLayer === 'front' ? 2 : scriptLayer === 'back' ? 0 : 1,
        ...(scriptOpacity === 0 && !isSelectedForEditing && { visibility: 'hidden' }),
        boxShadow: isSelectedForEditing
          ? '0 0 0 2px var(--mui-palette-primary-main, #1976d2)'
          : undefined,
        outline: isSelectedForEditing ? '1px solid #fff' : undefined,
        outlineOffset: -2,
        '&:hover': {
          backgroundColor: native || fill
            ? fill
            : isActive
              ? buttonColor
              : `${buttonColor}22`,
        },
        '&:active': {
          transform: isDragging || native ? undefined : 'scale(0.98)',
        },
        '@keyframes code-window-recording-pulse': {
          '0%, 100%': { opacity: 1 },
          '50%': { opacity: 0.5 },
        },
      }}
    >
      {marker && (
        <Box
          component="span"
          aria-hidden="true"
          data-native-type-marker={marker}
          sx={{
            position: 'absolute',
            top: 3,
            left: 3,
            width: 6,
            height: 6,
            backgroundColor: 'currentColor',
            pointerEvents: 'none',
            ...(marker === 'circle'
              ? { borderRadius: '50%' }
              : { clipPath: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)' }),
          }}
        />
      )}
      {isRecording && isActive && (
        <FiberManualRecordIcon
          sx={{
            flex: '0 0 auto',
            fontSize: '0.75rem',
            animation: 'code-window-recording-pulse 1.5s ease-in-out infinite',
            color: 'error.main',
            mr: 0.25,
          }}
        />
      )}
      {titleVisible && (
        <Box
          component="span"
          data-code-window-title
          sx={{
            color: scriptTitleColor,
            ...(overflowingNativeTitle
              ? { flex: '0 0 auto', pointerEvents: 'none' }
              : { overflow: 'hidden', textOverflow: 'ellipsis' }),
            whiteSpace: wrap ? 'pre-wrap' : 'nowrap',
            overflowWrap: wrap ? 'anywhere' : undefined,
            textDecoration: native?.name?.underline ? 'underline' : undefined,
            minWidth: 0,
            ...(showHotkey && { lineHeight: 1.15 }),
            ...(output !== undefined &&
              !overflowingNativeTitle && { maxWidth: '50%' }),
          }}
        >
          {displayText}
        </Box>
      )}
      {output !== undefined && (
        <Box
          component="output"
          aria-label="SHOW 出力"
          aria-live="off"
          sx={{
            color: scriptOutputColor ?? nativeCodeWindowColor(outputStyle?.color),
            ...(outputFont && { fontFamily: outputFont }),
            textDecoration: outputStyle?.underline ? 'underline' : undefined,
            minWidth: 0,
            ml: 0.5,
            pl: 0.5,
            borderInlineStart: '1px solid currentColor',
            fontSize: outputStyle?.fontSize ?? '0.82em',
            lineHeight: 1.15,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {output}
        </Box>
      )}
      {showBadge && (
        <Box
          data-code-window-shortcut={nativeKey ? 'source' : 'local'}
          component="span"
          sx={{
            ...(stackedBadge
              ? {
                  position: 'absolute',
                  right: 4,
                  bottom: 2,
                  maxWidth: 'calc(100% - 8px)',
                }
              : { flex: '0 0 auto', maxWidth: '45%', ml: 0.375 }),
            boxSizing: 'border-box',
            px: 0.5,
            borderRadius: '3px',
            color: nativeCodeWindowColor(keyStyle?.color),
            ...(keyFontFamily && { fontFamily: keyFontFamily }),
            ...(keyStyle?.underline && { textDecoration: 'underline' }),
            fontSize: displayFontSize,
            lineHeight: 1.15,
            backgroundColor: 'rgba(0,0,0,0.16)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          {badgeLabel}
        </Box>
      )}
      {children}
    </Box>
  );
};
