// @ts-nocheck — vendored from react-native-draggable-flatlist 4.0.3 (see hooks/useCellTranslate.tsx for the Tab Rat change)
import React from "react";

// Fixes bug with useMemo + generic types:
// https://github.com/DefinitelyTyped/DefinitelyTyped/issues/37087#issuecomment-542793243
export const typedMemo: <T>(c: T) => T = React.memo;
