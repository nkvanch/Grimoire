// The screen stays on while the app is open: a character sheet has to stay readable at the table.
// Not expo's own useKeepAwake. When Android closes the app's screen but keeps its process (Back after opening the app from a link, for
// one), that hook lets go too late: the call finds no screen, fails, and leaves its tag behind. The next opening then counts the
// screen as kept awake already and never asks for it. So nothing is let go at closing (a closed screen takes its setting with it), and
// a tag left behind is cleared before asking again.
import { useEffect } from 'react';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

const ignore = () => {}; // the app works the same with a screen that may go dark (a browser can refuse)

export function useScreenStaysOn(): void {
  useEffect(() => {
    void deactivateKeepAwake()
      .catch(ignore)
      .then(() => activateKeepAwakeAsync())
      .catch(ignore);
  }, []);
}
