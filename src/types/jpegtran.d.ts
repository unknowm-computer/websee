declare module 'js-mozjpeg/src/jpegtran.min.js' {
  export default function jpegtran(
    image: Uint8Array,
    options: string[],
  ): { data: Uint8Array; stderr: string } | Error
}
