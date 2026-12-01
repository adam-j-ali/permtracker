/**
 * Copy a picture the site draws (a PNG route) to the clipboard, so it can be pasted into a chat or a post.
 *
 * The fetch goes inside the ClipboardItem as a promise, so Safari still counts it as part of the click. Throws when
 * the browser has no picture clipboard or the picture didn't load, and the caller says so in words: a picture that
 * can't be copied can still be saved.
 */
export async function copyPicture(src: string): Promise<void> {
  if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) throw new Error("no picture clipboard");
  const blob = fetch(src).then((r) => {
    if (!r.ok) throw new Error(`picture answered ${r.status}`);
    return r.blob();
  });
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}
