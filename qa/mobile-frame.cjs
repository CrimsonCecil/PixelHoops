// The game runs in a landscape viewport. Use the page for device events and the frame for game state.
module.exports = async function mobileFrame(page) {
  const court = await page.waitForSelector('#mobile-court');
  const frame = await court.contentFrame();
  await frame.waitForFunction(() => innerWidth >= innerHeight && window.PH?.mobile);
  return frame;
};