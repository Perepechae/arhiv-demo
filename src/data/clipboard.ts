export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const previous = document.activeElement as HTMLElement | null;
    const input = document.createElement('textarea');
    input.value = text;
    input.setAttribute('readonly', '');
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      /* Browser may refuse copying. */
    }
    input.remove();
    previous?.focus();
    return ok;
  }
}
export function localLink(path: string) {
  return `${location.origin}${import.meta.env.BASE_URL}#${path}`;
}
