import { config } from "zod";

/** The content policy forbids code made from text. This has to run before the schemas of packages/core are made. */
config({ jitless: true });
