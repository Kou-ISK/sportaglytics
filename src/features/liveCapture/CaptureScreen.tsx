import type { ReactElement } from 'react';
import { CaptureSetupView } from './CaptureSetupView';
import { useCaptureController } from './useCaptureController';

export const CaptureScreen = (): ReactElement => {
  const controller = useCaptureController();
  return (
    <CaptureSetupView
      {...controller}
      onHide={controller.hide}
      onNameChange={controller.setName}
      onSourcesChange={controller.setSources}
      onQualityChange={controller.setQuality}
      onRefreshDevices={() => {
        void controller.refreshDevices();
      }}
      onAddSource={controller.addSource}
      onAppend={() => {
        void controller.start(true);
      }}
      onStart={() => {
        void controller.start();
      }}
      onStop={() => {
        void controller.stop(true);
      }}
      onRetry={(id) => {
        void controller.retry(id);
      }}
    />
  );
};
