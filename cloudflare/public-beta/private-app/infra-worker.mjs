import handler from '../../infra-watch-worker.mjs';
import {privateFeed} from './feed-boundary.mjs';
export default privateFeed(handler,['/infra-watch']);
