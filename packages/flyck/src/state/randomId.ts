/** OTel-compatible random hexadecimal ids without depending on browser crypto. */
export function randomId(bytes: number) {
  let id = "";
  for (let index = 0; index < bytes; index++)
    id += Math.floor(Math.random() * 256)
      .toString(16)
      .padStart(2, "0");
  return id;
}
