#include "AppleClipExport.hpp"
#import <AVFoundation/AVFoundation.h>
#import <Foundation/Foundation.h>
#include <cmath>
#include <poll.h>
#include <sys/stat.h>
#include <unistd.h>

// Separate non-UI mode of the existing signed helper; no playback session,
// image queue, source conversion or renderer-selected executable is involved.
namespace {
bool numeric(id value) {
  return [value isKindOfClass:NSNumber.class] &&
    CFGetTypeID((__bridge CFTypeRef)value) != CFBooleanGetTypeID() &&
    std::isfinite([value doubleValue]);
}
bool parentConnected() {
  pollfd descriptor{STDIN_FILENO, POLLIN | POLLHUP | POLLERR, 0};
  return poll(&descriptor, 1, 0) >= 0 &&
    !(descriptor.revents & (POLLHUP | POLLERR | POLLNVAL));
}
bool awaitSignal(dispatch_semaphore_t signal, double deadline) {
  while (NSProcessInfo.processInfo.systemUptime < deadline && parentConnected()) {
    if (!dispatch_semaphore_wait(signal, dispatch_time(DISPATCH_TIME_NOW, 10000000))) return true;
  }
  return false;
}
bool load(id<AVAsynchronousKeyValueLoading> object, NSArray<NSString *> *keys, double deadline) {
  dispatch_semaphore_t signal = dispatch_semaphore_create(0);
  [object loadValuesAsynchronouslyForKeys:keys completionHandler:^{ dispatch_semaphore_signal(signal); }];
  if (!awaitSignal(signal, deadline)) return false;
  for (NSString *key in keys) if ([object statusOfValueForKey:key error:nil] != AVKeyValueStatusLoaded) return false;
  return true;
}
CMTime time(double seconds) { return CMTimeMake(llround(seconds * 120000000.0), 120000000); }
bool covers(CMTimeRange available, CMTimeRange requested) {
  return CMTIMERANGE_IS_VALID(available) && CMTimeRangeContainsTimeRange(available, requested);
}
bool format(AVAssetTrack *track, FourCharCode codec) {
  NSArray *descriptions = track.formatDescriptions;
  return descriptions.count == 1 &&
    CMFormatDescriptionGetMediaSubType((__bridge CMFormatDescriptionRef)descriptions[0]) == codec;
}
int unsupported(int version, NSString *reason) {
  if (!parentConnected()) return 1;
  NSDictionary *receipt = @{@"version": @(version), @"status": @"unsupported", @"reason": reason};
  NSData *data = [NSJSONSerialization dataWithJSONObject:receipt options:0 error:nil];
  if (!data || !parentConnected()) return 1;
  [[NSFileHandle fileHandleWithStandardOutput] writeData:data];
  [[NSFileHandle fileHandleWithStandardOutput] writeData:[@"\n" dataUsingEncoding:NSUTF8StringEncoding]];
  return 0;
}
bool safePath(id value) {
  return [value isKindOfClass:NSString.class] && [value length] > 0 &&
    [value length] <= 4096 && [value isAbsolutePath] &&
    [value rangeOfString:@"\0"].location == NSNotFound;
}
}

int runAppleClipExport(const char *requestPath) {
  @autoreleasepool {
    // Parent owns the pipe. EOF ends work even if Main exits during export.
    struct stat input, requestStat;
    if (fstat(STDIN_FILENO, &input) || !S_ISFIFO(input.st_mode) ||
        lstat(requestPath, &requestStat) || !S_ISREG(requestStat.st_mode) ||
        requestStat.st_size <= 0 || requestStat.st_size > 65536) return 65;
    NSData *data = [NSData dataWithContentsOfFile:@(requestPath)];
    if (!data || data.length > 65536) return 65;
    NSDictionary *request = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
    if (![request isKindOfClass:NSDictionary.class] || !numeric(request[@"version"])) return 65;
    int version = [request[@"version"] intValue];
    NSSet *keys = version == 2 ? [NSSet setWithArray:@[@"version", @"source", @"output", @"audioTrack", @"start", @"duration", @"maxOutputBytes", @"deadlineSeconds"]] : [NSSet setWithArray:@[@"version", @"source", @"output", @"audioTrack", @"start", @"duration", @"maxOutputBytes"]];
    if (![request isKindOfClass:NSDictionary.class] ||
        ![[NSSet setWithArray:request.allKeys] isEqualToSet:keys] ||
        ([request[@"version"] doubleValue] != 1 && [request[@"version"] doubleValue] != 2) ||
        !numeric(request[@"start"]) || !numeric(request[@"duration"]) ||
        !numeric(request[@"audioTrack"]) || !numeric(request[@"maxOutputBytes"]) || !safePath(request[@"source"]) || !safePath(request[@"output"])) return 65;
    double start = [request[@"start"] doubleValue], duration = [request[@"duration"] doubleValue];
    double audioIndex = [request[@"audioTrack"] doubleValue];
    double maxOutputBytes = [request[@"maxOutputBytes"] doubleValue];
    if (version == 2 && !numeric(request[@"deadlineSeconds"])) return 65;
    double deadlineSeconds = version == 2 ? [request[@"deadlineSeconds"] doubleValue] : 110;
    if (start < 0 || start >= 86400 || duration <= 0 || duration > 7200 ||
        maxOutputBytes < 1 || maxOutputBytes > (version == 2 ? 32.0 : 8.0) * 1024 * 1024 * 1024 || maxOutputBytes != floor(maxOutputBytes) ||
        deadlineSeconds < 1 || deadlineSeconds > 600 || deadlineSeconds != floor(deadlineSeconds) ||
        audioIndex < 0 || audioIndex > 63 || audioIndex != floor(audioIndex)) return 65;
    NSURL *sourceURL = [NSURL fileURLWithPath:request[@"source"]], *outputURL = [NSURL fileURLWithPath:request[@"output"]];
    if ([[NSFileManager defaultManager] fileExistsAtPath:outputURL.path]) return 65;
    AVURLAsset *asset = [AVURLAsset URLAssetWithURL:sourceURL options:@{AVURLAssetPreferPreciseDurationAndTimingKey:@YES}];
    const double deadline = NSProcessInfo.processInfo.systemUptime + deadlineSeconds;
    if (!load(asset, @[@"tracks", @"duration", @"hasProtectedContent"], deadline) || asset.hasProtectedContent) {
      [asset cancelLoading]; return 1;
    }
    NSArray<AVAssetTrack *> *videos = [asset tracksWithMediaType:AVMediaTypeVideo], *audios = [asset tracksWithMediaType:AVMediaTypeAudio];
    if (videos.count != 1) return 1;
    AVAssetTrack *video = videos[0];
    if (!load(video, @[@"formatDescriptions", @"timeRange", @"naturalTimeScale", @"preferredTransform"], deadline) ||
        !format(video, kCMVideoCodecType_H264)) return 1;
    CMTimeRange range = CMTimeRangeMake(time(start), time(duration));
    if (!covers(video.timeRange, range)) return unsupported(version, @"range-not-covered");
    if (audios.count == 0 && audioIndex == 0) return unsupported(version, @"no-audio");
    if ((NSUInteger)audioIndex >= audios.count) return 1;
    AVAssetTrack *audio = audios[(NSUInteger)audioIndex];
    if (!load(audio, @[@"formatDescriptions", @"timeRange", @"naturalTimeScale"], deadline) ||
        !format(audio, kAudioFormatMPEG4AAC)) return 1;
    if (!covers(audio.timeRange, range)) return unsupported(version, @"range-not-covered");
    // v1 requires the duration to be within 1/120000 s after passthrough.
    // Route an unrepresentable edit before a candidate or encoder exists.
    if (version == 1) {
      if (video.naturalTimeScale <= 0) return 1;
      CMTime nearest = CMTimeConvertScale(range.duration, video.naturalTimeScale,
                                          kCMTimeRoundingMethod_RoundHalfAwayFromZero);
      if (!CMTIME_IS_NUMERIC(nearest)) return 1;
      if (fabs(CMTimeGetSeconds(nearest) - duration) > 1.0 / 120000)
        return unsupported(version, @"fractional-duration");
    }
    // Nonzero passthrough edits can lose AAC samples on clocks such as
    // 44.1 kHz. Use the bounded encoder before creating any output.
    if (start > 0) {
      auto description = (__bridge CMAudioFormatDescriptionRef)audio.formatDescriptions.firstObject;
      const AudioStreamBasicDescription *asbd = CMAudioFormatDescriptionGetStreamBasicDescription(description);
      if (!asbd || !std::isfinite(asbd->mSampleRate) || asbd->mSampleRate <= 0) return 1;
      if (std::fmod(asbd->mSampleRate, 1000.0) != 0.0)
        return unsupported(version, @"aac-edit-clock");
    }
    AVMutableComposition *composition = [AVMutableComposition composition];
    AVMutableCompositionTrack *v = [composition addMutableTrackWithMediaType:AVMediaTypeVideo preferredTrackID:kCMPersistentTrackID_Invalid];
    AVMutableCompositionTrack *a = [composition addMutableTrackWithMediaType:AVMediaTypeAudio preferredTrackID:kCMPersistentTrackID_Invalid];
    if (!v || !a) return 1;
    v.naturalTimeScale = video.naturalTimeScale; a.naturalTimeScale = audio.naturalTimeScale;
    v.preferredTransform = video.preferredTransform;
    // Preserve the exact composition range; never widen to a keyframe.
    if (![v insertTimeRange:range ofTrack:video atTime:kCMTimeZero error:nil] ||
        ![a insertTimeRange:range ofTrack:audio atTime:kCMTimeZero error:nil]) return 1;
    AVAssetExportSession *session = [[AVAssetExportSession alloc] initWithAsset:composition presetName:AVAssetExportPresetPassthrough];
    if (!session) return 1;
    dispatch_semaphore_t compatible = dispatch_semaphore_create(0);
    __block BOOL supported = NO;
    [session determineCompatibleFileTypesWithCompletionHandler:^(NSArray<AVFileType> *types) {
      supported = [types containsObject:AVFileTypeMPEG4]; dispatch_semaphore_signal(compatible);
    }];
    if (!awaitSignal(compatible, deadline) || !supported) return 1;
    session.fileLengthLimit = (int64_t)maxOutputBytes;
    session.outputURL = outputURL; session.outputFileType = AVFileTypeMPEG4;
    session.timeRange = CMTimeRangeMake(kCMTimeZero, range.duration);
    dispatch_semaphore_t finished = dispatch_semaphore_create(0);
    [session exportAsynchronouslyWithCompletionHandler:^{ dispatch_semaphore_signal(finished); }];
    if (!awaitSignal(finished, deadline)) {
      [session cancelExport];
      // Best-effort bounded drain. Main retains ownership until process close.
      dispatch_semaphore_wait(finished, dispatch_time(DISPATCH_TIME_NOW, 2000000000));
      return 1;
    }
    struct stat candidateStat;
    if (session.status != AVAssetExportSessionStatusCompleted || !parentConnected() ||
        lstat(outputURL.fileSystemRepresentation, &candidateStat) || !S_ISREG(candidateStat.st_mode) ||
        candidateStat.st_size <= 0 || candidateStat.st_size > maxOutputBytes) return 1;
    AVURLAsset *output = [AVURLAsset URLAssetWithURL:outputURL options:@{AVURLAssetPreferPreciseDurationAndTimingKey:@YES}];
    if (!load(output, @[@"duration"], deadline) ||
        !CMTIME_IS_NUMERIC(output.duration)) return 1;
    const double actualDuration = CMTimeGetSeconds(output.duration);
    if (version == 1) {
      if (fabs(actualDuration - duration) > 1.0 / 120000) return 1;
    } else {
      if (!load(output, @[@"tracks"], deadline)) return 1;
      NSArray<AVAssetTrack *> *outputVideos = [output tracksWithMediaType:AVMediaTypeVideo];
      if (outputVideos.count != 1 ||
          !load(outputVideos[0], @[@"naturalTimeScale"], deadline) ||
          !nativeExportDurationMatches(actualDuration, duration, outputVideos[0].naturalTimeScale)) return 1;
    }
    NSDictionary *receipt = @{@"version":@(version), @"status":@"completed", @"duration":@(CMTimeGetSeconds(output.duration)), @"audioTrack":@((int)audioIndex)};
    NSData *result = [NSJSONSerialization dataWithJSONObject:receipt options:0 error:nil];
    if (!result || !parentConnected()) return 1;
    [[NSFileHandle fileHandleWithStandardOutput] writeData:result];
    [[NSFileHandle fileHandleWithStandardOutput] writeData:[@"\n" dataUsingEncoding:NSUTF8StringEncoding]];
    return 0;
  }
}
