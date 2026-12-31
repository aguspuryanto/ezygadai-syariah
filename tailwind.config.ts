import type { Config } from "tailwindcss";
const config: Config = { content:["./src/**/*.{js,ts,jsx,tsx,mdx}"], theme:{extend:{colors:{brand:{50:"#effcf6",100:"#d8f8e7",500:"#159765",600:"#0f8055",700:"#0b6545",900:"#123b2c"}}}}, plugins:[] };
export default config;
