/** Scene registry, in walking order (the Gate is the HTML overlay in index.html). */
import type { SceneModule } from './kit';
import { thisway } from './thisway';
import { walkway } from './walkway';
import { film } from './film';
import { witnesses } from './witnesses';
import { kids } from './kids';
import { sunday } from './sunday';
import { turn } from './turn';
import { prayer } from './prayer';
import { heritage } from './heritage';

export const SCENES: SceneModule[] = [thisway, walkway, film, witnesses, kids, sunday, turn, prayer, heritage];
