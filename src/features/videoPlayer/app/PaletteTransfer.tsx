import { useState } from 'react';
import {
  Button,
  Stack,
  TextField,
  Typography,
  Checkbox,
  FormControlLabel,
} from '@mui/material';
import type { CodeWindowLayout } from '../../../types/settings/coreTypes';
import { choosePaletteSource } from '../components/Controls/gateways/codeWindowRuntimeFileGateway';
import { applyPaint, buttonPalette } from './buttonPalette';

export function PaletteTransfer({
  layout,
  ids,
  apply,
}: {
  layout: CodeWindowLayout;
  ids: string[];
  apply: (layout: CodeWindowLayout) => void;
}) {
  const [choices, setChoices] = useState<ReturnType<typeof buttonPalette>>();
  const [selected, select] = useState('');
  const [resize, setResize] = useState(false);
  const [pending, setPending] = useState(false);
  const item = choices?.find((x) => String(x.index) === selected);
  const next = item && applyPaint(layout, ids, item, resize);
  return (
    <Stack>
      <Button
        size="small"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          select('');
          setResize(false);
          setChoices(undefined);
          const source = await choosePaletteSource();
          setChoices(source ? buttonPalette(source) : []);
          setPending(false);
        }}
      >
        Sportscode の配色を選ぶ…
      </Button>
      {choices &&
        (choices.length ? (
          <Stack spacing={1}>
            <Typography variant="caption">
              不透明な基本色と、保存されていれば不透明な文字色を使います。画像、透明度、式、リンク、キーは取り込みません。
            </Typography>
            <TextField
              label="配色の見本"
              select
              size="small"
              value={selected}
              slotProps={{
                select: { native: true },
                inputLabel: { shrink: true },
              }}
              onChange={(e) => {
                select(e.target.value);
                setResize(false);
              }}
            >
              <option value="">選択してください</option>
              {choices.map((c) => (
                <option key={c.index} value={c.index}>
                  {c.index}. {c.color}
                  {c.textColor ? ' ／ ' + c.textColor : ''}
                  {c.size ? ' · ' + c.size.width + ' × ' + c.size.height : ''}
                </option>
              ))}
            </TextField>
            {item && (
              <>
                <Typography
                  align="center"
                  sx={{
                    bgcolor: item.color,
                    color: item.textColor ?? 'white',
                    p: 1,
                  }}
                >
                  基本色 {item.color}
                </Typography>
                {item.size && (
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={resize}
                        onChange={(e) => setResize(e.target.checked)}
                      />
                    }
                    label="幅と高さも合わせる"
                  />
                )}
                {!next && (
                  <Typography variant="caption">
                    選択をコード・ラベルに限定し、サイズがキャンバスに収まるか確認してください。
                  </Typography>
                )}
                <Button disabled={!next} onClick={() => next && apply(next)}>
                  選択した{ids.length}個に配色を適用
                </Button>
              </>
            )}
          </Stack>
        ) : (
          <Typography variant="caption">
            配色を選択していません。基本色が不透明なボタンのあるファイルを選んでください。
          </Typography>
        ))}
    </Stack>
  );
}
