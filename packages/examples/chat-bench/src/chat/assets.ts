// Artwork from public/ (written by scripts/generate-assets.ts). Nothing here is derived from the messages.
import alert from "../../public/icons/alert.svg";
import back from "../../public/icons/back.svg";
import camera from "../../public/icons/camera.svg";
import clock from "../../public/icons/clock.svg";
import mic from "../../public/icons/mic.svg";
import phone from "../../public/icons/phone.svg";
import play from "../../public/icons/play.svg";
import plus from "../../public/icons/plus.svg";
import send from "../../public/icons/send.svg";
import sticker from "../../public/icons/sticker.svg";
import ticks from "../../public/icons/ticks.svg";
import video from "../../public/icons/video.svg";
import tailIn from "../../public/chat/tail_in.svg";
import tailOut from "../../public/chat/tail_out.svg";
import wallpaper from "../../public/chat/wallpaper.svg";
import wave0 from "../../public/chat/wave_0.svg";
import wave1 from "../../public/chat/wave_1.svg";
import wave2 from "../../public/chat/wave_2.svg";
import wave3 from "../../public/chat/wave_3.svg";
import wave4 from "../../public/chat/wave_4.svg";
import wave5 from "../../public/chat/wave_5.svg";
import photo01 from "../../public/photos/photo_01.png";
import photo02 from "../../public/photos/photo_02.png";
import photo03 from "../../public/photos/photo_03.png";
import photo04 from "../../public/photos/photo_04.png";
import photo05 from "../../public/photos/photo_05.png";
import photo06 from "../../public/photos/photo_06.png";
import photo07 from "../../public/photos/photo_07.png";
import photo08 from "../../public/photos/photo_08.png";
import photo09 from "../../public/photos/photo_09.png";
import photo10 from "../../public/photos/photo_10.png";
import photo11 from "../../public/photos/photo_11.png";
import photo12 from "../../public/photos/photo_12.png";

export const icons = {
  alert,
  back,
  camera,
  clock,
  mic,
  phone,
  play,
  plus,
  send,
  sticker,
  ticks,
  video,
  tailIn,
  tailOut,
};
export { wallpaper };
export const waves = [wave0, wave1, wave2, wave3, wave4, wave5];

/** The bundled photos by file name, as a photo message names them. */
export const photos: Readonly<Record<string, typeof photo01>> = {
  "photo_01.png": photo01,
  "photo_02.png": photo02,
  "photo_03.png": photo03,
  "photo_04.png": photo04,
  "photo_05.png": photo05,
  "photo_06.png": photo06,
  "photo_07.png": photo07,
  "photo_08.png": photo08,
  "photo_09.png": photo09,
  "photo_10.png": photo10,
  "photo_11.png": photo11,
  "photo_12.png": photo12,
};
/** The contact's avatar. */
export const avatar = photo05;
