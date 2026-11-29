// Whether the server can transcribe speech itself (Sarvam), as /api/config
// reports it. Provided once by App; read by every voice step.
//
// When it can, a spoken answer is still heard live by Chrome — for the words
// on screen and to stop on silence — and the recording is then sent to the
// server, whose transcript is preferred. That matters most exactly where
// Chrome is weakest: a Kannada answer, or a session that ended having heard
// speech and returned nothing.

import { createContext } from "react";

export const ServerSttContext = createContext(false);
