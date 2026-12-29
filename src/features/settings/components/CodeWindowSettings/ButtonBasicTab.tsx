import { CodeBehaviorFields } from './CodeBehaviorFields';
import { defaultGuards,localGuards } from '../../../../types/settings/workingBehavior';
import { observedChartDetails } from '../../../../types/settings/observedChart';
import { nativeShortcutLabel } from '../../../../types/settings/nativeShortcut';
import React from 'react';
import {
  Button,
  Divider,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { ButtonHotkeyField } from './ButtonHotkeyField';
import { ButtonPlaceholderChips } from './ButtonPlaceholderChips';
import { NativeRecordingTimingView } from './NativeRecordingTimingView';
import type { ButtonBasicTabProps } from './ButtonBasicTab.types';

const MAX_RECORDING_PADDING_SECONDS = 600;

export const ButtonBasicTab = ({
  button,
  availableActions,
  availableLabelGroups,
  currentLabelGroup,
  nameInputRef,
  shortcutIssue,
  linked,
  onUpdate,
  onChange,
  onInsertPlaceholder,
  onNumberChange,
}: ButtonBasicTabProps) => {
  const notePrompt = React.useRef<HTMLDivElement>(null);
  const restorePromptFocus = () => {
    // Menu exit and dialog focus restoration can race in a floating window.
    // Only recover lost focus, never displace another control or window.
    const field = notePrompt.current;
    if (!field) return;
    const doc = field.ownerDocument;
    doc.defaultView?.requestAnimationFrame(() => {
      if (
        field.isConnected && doc.hasFocus() && doc.activeElement === doc.body &&
        field.closest('[role="dialog"]') && !field.closest('[aria-hidden="true"]')
      ) {
        field.querySelector<HTMLElement>('[role="combobox"]')?.focus({ preventScroll: true });
      }
    });
  };

  if (button.type === 'native') {
    const role = button.nativeOrigin?.role;
    const timing =
      role === 'code' ? button.nativeOrigin?.sourceTiming : undefined;
    return (
      <>
        <Typography variant="subtitle2" sx={{ mb: 1 }}>
          Sportscode由来（
          {role === 'code'
            ? 'コード'
            : role === 'label'
              ? 'ラベル'
              : '種類未確定'}
          ）
        </Typography>
        {role === 'unsupported' && button.nativeOrigin && (
          <Typography variant="caption" color="text.secondary" display="block">
            保存値 · 種別 {button.nativeOrigin.kind} ／ 動作 {button.nativeOrigin.actionTypeRaw === 'unreadable'
              ? '読取不可' : button.nativeOrigin.actionTypeRaw ?? '情報なし'}。種類を確定できないため操作とキーは無効です。
          </Typography>
        )}
        {role === 'unsupported' && button.nativeOrigin?.chartRaw && (
          <Typography variant="caption" color="text.secondary" display="block">
            {observedChartDetails(button.nativeOrigin.chartRaw)}
          </Typography>
        )}
        <TextField
          fullWidth
          size="small"
          label="ボタン名（自由入力）"
          value={button.name}
          onChange={(event) => onChange('name', event.target.value)}
          inputRef={nameInputRef}
          sx={{ mb: 1 }}
        />
        {button.nativeOrigin?.secondaryName && (
          <Typography variant="caption" color="text.secondary" display="block">
            原本の副名称：{button.nativeOrigin.secondaryName}
          </Typography>
        )}
        <Typography variant="caption" color="text.secondary">
          名前・配置・スクリプトを編集できます。対応するコードとラベルは割当キーでも操作できます。未確認の純正リンクは実行しません。
        </Typography>
        {(button.nativeOrigin?.shortcut ||
          button.nativeOrigin?.appearance?.showHotkey !== undefined) && (
          <Typography variant="caption" display="block">
            原本のキー割当：
            {button.nativeOrigin?.shortcut
              ? nativeShortcutLabel(button.nativeOrigin.shortcut) ||
                '表示できないキー'
              : 'なし'}
            {' ／ 表示設定：'}
            {button.nativeOrigin?.appearance?.showHotkey === undefined
              ? '未指定'
              : button.nativeOrigin.appearance.showHotkey
                ? '表示'
                : '非表示'}
          </Typography>
        )}
        {(role === 'code' || role === 'label') && (
          <>
            <Divider sx={{ my: 2 }} />
            <ButtonHotkeyField
              key={button.id}
              button={button}
              issue={shortcutIssue}
              onAssign={(key) => onChange('workingShortcut', {
                key: key ?? null,
                show: !!key && (button.workingShortcut?.show ?? button.nativeOrigin?.appearance?.showHotkey ?? true),
              })}
            />
            {button.workingShortcut && (
              <>
                {button.workingShortcut.key && (
                  <FormControlLabel
                    control={<Switch checked={button.workingShortcut.show}
                      onChange={(_, show) => onChange('workingShortcut', { ...button.workingShortcut, show })} />}
                    label="作業用キーをボタンに表示"
                  />
                )}
                <Button size="small" onClick={() => onChange('workingShortcut', undefined)}>
                  原本のキー設定に戻す
                </Button>
              </>
            )}
            <Typography variant="caption" display="block">
              キーの変更と解除は作業文書（STCW v11）に保存します。未対応の動作はキーを変更しても使えません。
            </Typography>
          </>
        )}
        {timing && <NativeRecordingTimingView timing={timing} />}
      </>
    );
  }
  return (
    <>
      <FormControl fullWidth size="small" sx={{ mb: 2 }}>
        <InputLabel>タイプ</InputLabel>
        <Select
          disabled={linked}
          value={button.type}
          label="タイプ"
          onChange={(event) => onChange('type', event.target.value)}
        >
          <MenuItem value="action">アクション</MenuItem>
          <MenuItem value="label">ラベル</MenuItem>
          {!linked && !button.hotkey && !button.copiedRecordingKey && !button.copiedShortcutEvent && [
            <MenuItem key="inactive" value="inactive">Inactive（見出し・背景）</MenuItem>,
            <MenuItem key="movie" value="movie">Action Make Movie（場面再生）</MenuItem>,
          ]}
          {!button.copiedRecordingKey && !button.copiedShortcutEvent && (
            <MenuItem value="toggle">Action Toggle（状態切替）</MenuItem>
          )}
        </Select>
      </FormControl>

      {button.type === 'inactive' || button.type==='movie' ? <>
        <TextField fullWidth size="small" label="ボタン名（自由入力）"
          inputRef={nameInputRef} value={button.name} onChange={e=>onChange('name',e.target.value)}/>
        <Typography variant="caption" display="block" sx={{my:1}}>
          {button.type==='inactive'?'クリックしても記録しません。Script で集計を表示するか、記録中のコードに条件付きでラベルを付けられます。':
            'Script で同じ場面集合を SHOW COUNT と SHOW に指定し、コード画面でクリックするか Report で確認します。'}
          保存には STCW v8 対応版が必要です。
        </Typography>
      </> : button.type === 'toggle' ? (
        <>
          <TextField fullWidth size="small" label="ボタン名（自由入力）"
            inputRef={nameInputRef} value={button.name}
            onChange={e => onChange('name', e.target.value)} />
          <Typography variant="caption" display="block" sx={{ my: 1 }}>
            コード画面で押すたびにオン・オフを切り替えます。区間は作りません。
            Script でボタンIDを設定し、別のラベルの STATE 条件から参照できます。
            別の Toggle へ右ドラッグすると排他になります。押下時の色は Script で Inactive の色を参照できます。
          </Typography>
        </>
      ) : button.type === 'action' ? (
        <>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: 'block', mb: 1 }}
          >
            チームを区別する場合は「チーム名 アクション名」形式で命名 （例:
            &quot;Team A ポゼッション&quot;, &quot;Team B Attack&quot;）
          </Typography>
          <FormControl fullWidth size="small" sx={{ mb: 2 }}>
            <InputLabel>アクション（プリセットから）</InputLabel>
            <Select
              value={availableActions.includes(button.name) ? button.name : ''}
              label="アクション（プリセットから）"
              onChange={(event) => onChange('name', event.target.value)}
            >
              {availableActions.map((action) => (
                <MenuItem key={action} value={action}>
                  {action}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            fullWidth
            size="small"
            label="ボタン名（自由入力）"
            value={button.name}
            onChange={(event) => onChange('name', event.target.value)}
            placeholder="例: ${Team1} タックル"
            inputRef={nameInputRef}
            sx={{ mb: 1 }}
          />
          <ButtonPlaceholderChips onInsertPlaceholder={onInsertPlaceholder} />

          <Divider sx={{ my: 2 }} />
          <CodeBehaviorFields value={localGuards(button)??defaultGuards} change={next=>
            onChange('workingBehavior',next.labels==='allow'&&!next.protect&&!next.populate?undefined:next)}/>
          <TextField select fullWidth size="small" label="自動メモ入力"
            ref={notePrompt}
            slotProps={{
              select: { MenuProps: { slotProps: { transition: { onExited: restorePromptFocus } } } },
            }}
            value={button.notePrompt ?? 'off'}
            onChange={event => onChange('notePrompt', event.target.value === 'off' ? undefined : event.target.value)}
            helperText="Enter で入力を終えて記録を続けます。">
            <MenuItem value="off">なし（手動のみ）</MenuItem>
            <MenuItem value="activation">記録開始時</MenuItem>
            <MenuItem value="deactivation">記録終了時</MenuItem>
          </TextField>
          <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
            記録範囲
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: 'block', mb: 1.5 }}
          >
            開始時刻より前の映像も含められます。手動終了と1クリックはボタンごとに選べます。
          </Typography>
          <FormControlLabel
            control={
              <Switch
                checked={button.recordingMode === 'single-click'}
                onChange={(_, checked) =>
                  onChange(
                    'recordingMode',
                    checked ? 'single-click' : undefined,
                  )
                }
              />
            }
            label="1クリックで記録"
            sx={{ mb: 1 }}
          />
          <TextField
            fullWidth
            size="small"
            type="number"
            label="開始前に含める秒数"
            value={button.leadTimeSeconds ?? 0}
            onChange={(event) =>
              onNumberChange(
                'leadTimeSeconds',
                event.target.value,
                0,
                MAX_RECORDING_PADDING_SECONDS,
              )
            }
            slotProps={{
              htmlInput: {
                min: 0,
                max: MAX_RECORDING_PADDING_SECONDS,
                step: 0.1,
              },
            }}
            sx={{ mb: 1 }}
          />
          <TextField
            fullWidth
            size="small"
            type="number"
            label={
              button.recordingMode === 'single-click'
                ? '開始から自動終了までの秒数'
                : '終了後に含める秒数'
            }
            value={button.lagTimeSeconds ?? 0}
            onChange={(event) =>
              onNumberChange(
                'lagTimeSeconds',
                event.target.value,
                0,
                MAX_RECORDING_PADDING_SECONDS,
              )
            }
            slotProps={{
              htmlInput: {
                min: 0,
                max: MAX_RECORDING_PADDING_SECONDS,
                step: 0.1,
              },
            }}
            sx={{ mb: 2 }}
          />
          {button.recordingMode === 'single-click' && (
            <FormControlLabel
              control={
                <Switch
                  checked={button.extendOnRepeat === true}
                  onChange={(_, checked) => onChange('extendOnRepeat', checked)}
                />
              }
              label="終了前にもう一度押すと延長"
            />
          )}
        </>
      ) : (
        <>
          <FormControl fullWidth size="small" sx={{ mb: 1 }}>
            <InputLabel>ラベルグループ（既存から選択）</InputLabel>
            <Select
              value={
                availableLabelGroups.find(
                  (group) => group.groupName === button.name,
                )
                  ? button.name
                  : ''
              }
              label="ラベルグループ（既存から選択）"
              onChange={(event) => {
                if (onUpdate) onUpdate({...button,name:event.target.value,labelValue:''});
                else onChange('name', event.target.value);
              }}
            >
              <MenuItem value="">
                <em>カスタム入力</em>
              </MenuItem>
              {availableLabelGroups.map((group) => (
                <MenuItem key={group.groupName} value={group.groupName}>
                  {group.groupName}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            fullWidth
            size="small"
            label="グループ名（自由入力）"
            value={button.name}
            onChange={(event) => onChange('name', event.target.value)}
            placeholder="例: Zone, Technique, Body Part"
            inputRef={nameInputRef}
            sx={{ mb: 1 }}
          />
          <ButtonPlaceholderChips onInsertPlaceholder={onInsertPlaceholder} />

          {currentLabelGroup ? (
            <>
              <FormControl fullWidth size="small" sx={{ mb: 1 }}>
                <InputLabel>ラベル値（既存から選択）</InputLabel>
                <Select
                  value={
                    currentLabelGroup.options.includes(button.labelValue || '')
                      ? button.labelValue
                      : ''
                  }
                  label="ラベル値（既存から選択）"
                  onChange={(event) =>
                    onChange('labelValue', event.target.value)
                  }
                >
                  <MenuItem value="">
                    <em>カスタム入力</em>
                  </MenuItem>
                  {currentLabelGroup.options.map((option) => (
                    <MenuItem key={option} value={option}>
                      {option}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                fullWidth
                size="small"
                label="ラベル値（自由入力）"
                value={button.labelValue || ''}
                onChange={(event) => onChange('labelValue', event.target.value)}
                placeholder="例: Left, Right, Center"
                sx={{ mb: 2 }}
              />
            </>
          ) : (
            <TextField
              fullWidth
              size="small"
              label="ラベル値"
              value={button.labelValue || ''}
              onChange={(event) => onChange('labelValue', event.target.value)}
              placeholder="ラベルの値を入力"
              sx={{ mb: 2 }}
            />
          )}
          <FormControlLabel
            control={
              <Switch
                disabled={linked}
                checked={button.labelTargetMode === 'linked'}
                onChange={(_, checked) =>
                  onChange('labelTargetMode', checked ? 'linked' : undefined)
                }
              />
            }
            label="リンク済みのコードだけに付ける"
          />
          {button.labelTargetMode === 'linked' && (
            <Typography
              variant="caption"
              color="text.secondary"
              display="block"
            >
              リンク設定で対象を指定します。停止の場合はラベルを付けてから記録を終了します。対象がなければ付与しません。
            </Typography>
          )}
        </>
      )}

      <Divider sx={{ my: 2 }} />

      {button.type!=='inactive' && button.type!=='movie' && <>
      <Typography variant="subtitle2" sx={{ mb: 1 }}>
        グループID（排他制御用）
      </Typography>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: 'block', mb: 1 }}
      >
        同じグループIDを持つボタンは排他的に動作します（1つ選択で他が解除）
      </Typography>
      <TextField
        fullWidth
        size="small"
        value={button.groupId || ''}
        onChange={(event) =>
          onChange('groupId', event.target.value || undefined)
        }
        placeholder="例: possession, scrum"
        sx={{ mb: 2 }}
      />

      <Divider sx={{ my: 2 }} />

      <ButtonHotkeyField
        key={button.id}
        button={button}
        issue={shortcutIssue}
        onAssign={(value) => onChange('hotkey', value)}
      />

      <FormControlLabel
        control={
          <Switch
            checked={Boolean(button.showHotkey)}
            disabled={!button.hotkey && !button.copiedRecordingKey && !button.copiedShortcutEvent}
            onChange={(event) => onChange('showHotkey', event.target.checked)}
          />
        }
        label="ショートカットキーをボタンに表示"
        sx={{ mt: 1 }}
      /></>}
    </>
  );
};
