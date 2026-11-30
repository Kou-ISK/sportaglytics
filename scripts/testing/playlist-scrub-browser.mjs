import assert from 'node:assert/strict';

// The real playlist controller, both HTMLVideoElements and their rVFC callbacks.
// The held network response makes an input between load() and metadata deterministic.
export async function checkPlaylistScrub(browser, origin) {
  for (const plain of [true, false]) {
    const page = await browser.newPage();
    let release = () => {};
    const gate = new Promise((ok) => {
      release = ok;
    });
    try {
      if (plain)
        await page.route('**/video.mp4*', async (route) => {
          await gate;
          await route.continue();
        });
      await page.goto(origin + '/?mode=playlist' + (plain ? '&plain' : ''), {
        waitUntil: 'domcontentloaded',
      });
      await page.waitForFunction(
        () =>
          window.reverseTest?.get().scrub &&
          document.querySelector('video')?.getAttribute('src'),
      );
      if (plain) {
        assert(
          await page.evaluate(() =>
            [...document.querySelectorAll('video')].every(
              (v) => v.readyState === 0,
            ),
          ),
        );
      } else {
        await page.waitForFunction(() =>
          window.reverseTest
            .get()
            .state()
            .every((v) => v.ready >= 2 && !v.seeking),
        );
      }
      for (const [i, target] of [
        15.2, 15.2, 7.2, 12.6, 5, 5.018, 38.5, 2.5,
      ].entries()) {
        await page.evaluate(
          ({ i, target }) => {
            const r = window.reverseTest.get();
            r.publications.length = 0;
            // On the cold first seek, the final target already belongs to the
            // user when metadata arrives. Later drags also supersede previews.
            r.scrub(i === 0 ? target : target - 0.09, false);
            r.scrub(target - 0.01, false);
            r.scrub(target, true);
          },
          { i, target },
        );
        release();
        await page
          .waitForFunction(
            (t) => {
              const r = window.reverseTest.get();
              return (
                !!r.error || (!r.scrubbing && Math.abs(r.time - t) < 0.00001)
              );
            },
            target,
            { timeout: 15000 },
          )
          .catch(async (err) => {
            console.error(
              await page.evaluate(() => {
                const r = window.reverseTest.get();
                return {
                  time: r.time,
                  error: r.error,
                  publications: r.publications,
                  state: r.state(),
                };
              }),
            );
            throw err;
          });
        const result = await page.evaluate(() => {
          const r = window.reverseTest.get();
          return {
            error: r.error,
            publications: r.publications,
            state: r.state(),
          };
        });
        assert.equal(result.error, '');
        assert(
          result.publications.length > 0 &&
            result.publications.every((t) => Math.abs(t - target) < 0.00001),
          JSON.stringify(result),
        );
        result.state.forEach((v, index) => {
          const part2 = !plain && target >= 12;
          const expected =
            target - (part2 ? 12 : 0) + (!plain && index === 1 ? 0.7 : 0);
          assert(
            v.ready >= 2 && !v.seeking && Math.abs(v.time - expected) < 0.00001,
            JSON.stringify(v),
          );
          assert.equal(new URL(v.source).searchParams.has('clip'), part2);
        });
      }
      console.log(
        `Playlist ${plain ? 'direct file (cold metadata)' : 'package (clip change, offset)'}: 8/8 scrub releases`,
      );
    } finally {
      release();
      await page.close();
    }
  }
}
