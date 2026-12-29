import React from 'react';
import {
  Button,
  Checkbox,
  FormControlLabel,
  Stack,
  TextField,
} from '@mui/material';
import type { CodeWindowButton } from '../../../../types/settings/coreTypes';
import type { WorkingAppearance } from '../../../../types/settings/workingAppearance';
import type { NativeRgba } from '../../../../types/settings/nativeAppearance';

function hex(c?: NativeRgba) {
  return (
    c &&
    '#' +
      [c.r, c.g, c.b]
        .map((n) =>
          Math.round(n * 255)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
  );
}

export function styleValues(button: CodeWindowButton) {
  const a = button.workingAppearance;
  const origin = button.nativeOrigin?.appearance;
  return {
    ...button,
    color: a?.fill ?? hex(origin?.fill) ?? button.color,
    fontSize: a?.fontSize ?? origin?.name?.fontSize ?? button.fontSize,
    borderRadius: a?.borderRadius ?? button.borderRadius,
    textAlign: a?.textAlign ?? button.textAlign,
  };
}

export function ButtonAppearanceControls({
  button,
  update,
}: {
  button: CodeWindowButton;
  update: (a: WorkingAppearance | undefined) => void;
}) {
  const view = button.workingAppearance;
  const origin = button.nativeOrigin?.appearance;
  const change = (patch: WorkingAppearance) => update({ ...view, ...patch });
  const reset = { ...view };
  for (const key of Object.keys(reset) as (keyof WorkingAppearance)[]) {
    if (key !== 'locked' && key !== 'originalFrame') delete reset[key];
  }
  const role = button.nativeOrigin?.role;
  return (
    <Stack spacing={1} sx={{ my: 2 }}>
      <TextField
        type="color"
        label="枠線の色"
        size="small"
        value={view?.stroke ?? hex(origin?.border) ?? '#000000'}
        onChange={(e) => change({ stroke: e.target.value })}
      />
      <TextField
        type="number"
        label="枠線の幅 (px)"
        size="small"
        inputProps={{ min: 0, max: 20, step: 0.5 }}
        value={view?.strokeWidth ?? origin?.borderWidth ?? 1}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n))
            change({ strokeWidth: Math.max(0, Math.min(20, n)) });
        }}
      />
      {button.type === 'native' && (
        <>
          <FormControlLabel
            label="タイトルを表示"
            control={
              <Checkbox
                checked={view?.showTitle ?? origin?.showTitle ?? true}
                onChange={(_, showTitle) => change({ showTitle })}
              />
            }
          />
          <FormControlLabel
            label="タイトルを折り返す"
            control={
              <Checkbox
                checked={view?.wrapText ?? origin?.wrapText ?? false}
                onChange={(_, wrapText) => change({ wrapText })}
              />
            }
          />
          {(role === 'code' || role === 'label') && (
            <FormControlLabel
              label="ボタンの種類を表示"
              control={
                <Checkbox
                  checked={
                    view?.showIdentifiers ?? origin?.showIdentifiers ?? false
                  }
                  onChange={(_, showIdentifiers) => change({ showIdentifiers })}
                />
              }
            />
          )}
        </>
      )}
      <Button
        disabled={Object.keys(reset).length === Object.keys(view ?? {}).length}
        onClick={() => update(Object.keys(reset).length ? reset : undefined)}
      >
        {button.type === 'native' ? '外観を原本に戻す' : '枠線を初期設定に戻す'}
      </Button>
    </Stack>
  );
}
