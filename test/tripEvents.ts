import assert from "node:assert/strict"
import { browserTransport, createApi } from "../client/services/api.ts"

// A page and its History tab share the same trip stream. Journey History
// also listens to the other member trips; those must not wake the trip page.
const events = new EventTarget()
const api = createApi({
  ...browserTransport(""),
  subscribe(token, on) {
    const message = () => on("message")
    events.addEventListener(token, message)
    return () => events.removeEventListener(token, message)
  },
})
let page = 0
let history = 0
const closePage = api.watch(["first"], () => page++)
const closeHistory = api.watch(["first", "second"], () => history++)

events.dispatchEvent(new Event("first"))
assert.deepEqual([page, history], [1, 1], "both readers see a change on their shared trip")
events.dispatchEvent(new Event("second"))
assert.deepEqual([page, history], [1, 2], "only Journey History sees a change on the other trip")
closePage()
events.dispatchEvent(new Event("first"))
assert.deepEqual([page, history], [1, 3], "closing the first reader leaves History live")
closeHistory()
events.dispatchEvent(new Event("first"))
assert.deepEqual([page, history], [1, 3], "closed readers do not receive changes")
console.log("Trip watch checks passed")
