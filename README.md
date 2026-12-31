# Article reader

Paste a link to an article and listen to it, on a calm page that highlights the words as they are read.

- Choose from 28 built-in local AI neural voices (Kokoro-82M) or your computer's voices, plus reading speed
- Drag the progress bar to hear a part again
- Tables are read row by row, and pictures by their description
- Optional soft background sound

It works in Microsoft Edge, Chrome and Brave on a computer. Local AI voices run 100% in your browser (with a one-time ~92 MB model download cached locally) with no account or API key required.

## Install it

1. Clone or download this repository (if you cloned from source without `vendor/`, run `npm install && npm run build`).
2. Open `edge://extensions` (or `chrome://extensions`, or `brave://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the folder that contains `manifest.json`.

The reader opens by itself.

## Use it

- **With a link:** paste it in the box at the top of the reader, then press play.
- **From an article:** click the Article reader button in the browser's toolbar. If you don't see it, click the puzzle icon first.
- **Voices:** open **Settings** in the player to switch between 28 local AI neural voices (20 US English + 8 British English) or your system/browser voices.

## Good to know

- The browser will say the add-on can read all websites. It needs that to open the links you paste. It reads a page only when you paste its link or click the button.
- Your articles are saved only in your browser. Local AI voices download the open-source Kokoro-82M ONNX model (~92 MB) from Hugging Face once and run entirely on your device afterward — your article text is never sent to any TTS server. Voices marked **Online** under "On this computer" send text to the OS/browser voice provider. The page's fonts come from Google.
- Some pages can't be read, such as PDFs. Copy the text and paste it instead.
