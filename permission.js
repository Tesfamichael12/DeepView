// A side panel cannot show Chrome's microphone prompt, but an ordinary
// extension tab can. The grant applies to the whole extension, so once it is
// given here the side panel can open the microphone on its own.
const title = document.getElementById('title');
const message = document.getElementById('message');
const retry = document.getElementById('retry');

async function request() {
  retry.hidden = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    title.textContent = 'Microphone enabled';
    message.textContent = 'You can go back to DeepView. This tab will close by itself.';
    chrome.runtime.sendMessage({ type: 'deepview:mic-granted' }).catch(() => {});
    setTimeout(() => window.close(), 1500);
  } catch (error) {
    title.textContent = 'Microphone not available';
    message.textContent =
      error.name === 'NotAllowedError'
        ? 'Access was blocked. Click the icon at the left of the address bar, set Microphone to “Allow”, then try again.'
        : `Chrome could not open a microphone (${error.message}).`;
    retry.hidden = false;
  }
}

retry.addEventListener('click', request);
request();
