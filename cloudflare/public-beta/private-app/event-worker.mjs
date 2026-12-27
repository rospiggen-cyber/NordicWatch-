import handler from '../../event-feed-worker.js';
export {KVCatalog} from '../../event-feed-worker.js';
import {privateFeed} from './feed-boundary.mjs';
export default privateFeed(handler,['/events','/news','/event-states','/germany-infrastructure','/situations','/strategic','/earth-observation']);
