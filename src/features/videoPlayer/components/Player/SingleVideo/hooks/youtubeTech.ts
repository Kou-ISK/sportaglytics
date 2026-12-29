// The adapter registers itself with Video.js and requests the IFrame API.
// Only evaluating it after an explicit YouTube selection keeps local playback offline.
export const registerYouTubeTech = async (): Promise<void> => {
  await import('videojs-youtube');
};
