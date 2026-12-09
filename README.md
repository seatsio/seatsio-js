# seatsio-js, the official Seats.io JS SDK

[![Build](https://github.com/seatsio/seatsio-js/workflows/Build/badge.svg)](https://github.com/seatsio/seatsio-js/actions/workflows/build.yml)
[![npm version](https://badge.fury.io/js/seatsio.svg)](https://badge.fury.io/js/seatsio)

This is the official JavaScript client library for the [Seats.io V2 REST API](https://docs.seats.io/docs/api-overview).

> [!IMPORTANT]
> **❗️ Read This First!**
>
> `seatsio-js` requires your seats.io secret key. This key carries many privileges, including creating events, booking and releasing seats, and more. If you use this lib in a browser, you are exposing your secret key to your user.
>   
> This means you can **only** use `seatsio-js`:
>
> * on the server (Node), just like any other seats.io API client library
> * in the browser, in a secure, password-protected backoffice application for administrators. Never, ever on pages that are accessible by your customers or ticket buyers. 
>
> **👉 Only use this in browser code if you know what you're doing. You have been warned :)** 

## Installing
For Node, you can install using yarn or npm:

```sh
yarn add seatsio
# or
npm install seatsio --save
```

## Usage

### General instructions

To use this library, you'll need to create a `SeatsioClient`:

```js
import { SeatsioClient, Region } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <WORKSPACE SECRET KEY>)
...
```

You can find your _workspace secret key_ in the [settings section of the workspace](https://app.seats.io/workspace-settings). It is important that you keep your _secret key_ private and not expose it in-browser calls unless it is password protected.

The region should correspond to the region of your account:

- `Region.EU()`: Europe
- `Region.NA()`: North-America
- `Region.SA()`: South-America
- `Region.OC()`: Oceania

If you're unsure about your region, have a look at your [company settings page](https://app.seats.io/company-settings).

### Creating a chart and an event

```js
import { SeatsioClient, Region } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <WORKSPACE SECRET KEY>)
let chart = await client.charts.create()
let event = await client.events.create(chart.key)
console.log(`Created a chart with key ${chart.key} and an event with key: ${event.key}`)
```

### Creating multiple events

```js
import { SeatsioClient, Region, Events } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <WORKSPACE SECRET KEY>)
let chart = await client.charts.create()
let events = await client.events.createMultiple(chart.key, [ Events.eventCreationParams(), Events.eventCreationParams('aSpecificEventKey') ])
for (const event of events) {
    console.log(`Created an event with key: ${event.key}`)
}
```

### Booking objects

Booking an object changes its status to `booked`. Booked seats are not selectable on a rendered chart.

[https://docs.seats.io/docs/api-book-objects](https://docs.seats.io/docs/api-book-objects).

```js
import { SeatsioClient, Region } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <WORKSPACE SECRET KEY>)
await client.events.book(<AN EVENT KEY>, ['A-1', 'A-2'])
```

### Booking objects that are on `HOLD`

```js
import { SeatsioClient, Region } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <WORKSPACE SECRET KEY>)
await client.events.book(<AN EVENT KEY>, ["A-1", "A-2"], <A HOLD TOKEN>)
```

### Booking general admission (GA) areas

Either

```js
import { SeatsioClient, Region } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <WORKSPACE SECRET KEY>)
await client.events.book(<AN EVENT KEY>, ["GA1", "GA1", "GA1"])
```

Or:

```js
import { SeatsioClient, Region } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <WORKSPACE SECRET KEY>)
await client.events.book(<AN EVENT KEY>, {"objectId": "GA1", "quantity" : 3})
```

### Releasing objects

Releasing objects changes its status to `free`. Free seats are selectable on a rendered chart.

[https://docs.seats.io/docs/api-release-objects](https://docs.seats.io/docs/api-release-objects).

```js
import { SeatsioClient, Region } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <WORKSPACE SECRET KEY>)
await client.events.release(<AN EVENT KEY>, ["A-1", "A-2"])
```

### Changing object status

Changes the object status to a custom status of your choice. If you need more statuses than just booked and free, you can use this to change the status of a seat, table or booth to your own custom status.

[https://docs.seats.io/docs/api-custom-object-status](https://docs.seats.io/docs/api-custom-object-status)

```js
import { SeatsioClient, Region } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <WORKSPACE SECRET KEY>)
await client.events.changeObjectStatus(<AN EVENT KEY>, ["A-1", "A-2"], "unavailable")
```
### Listing status changes

`statusChanges` method returns a `Lister`. You can use `statusChanges().all()`, which returns an AsyncIterator, in a `for await` loop to iterate over all status changes.

```js
for await (let statusChange of client.events.statusChanges(<AN EVENT KEY>).all()) {
    //Do something with the status change
}
```

You can alternatively use the paginated methods to retrieve status changes. To list status changes that comes after or before a given status change, you can use `statusChanges().pageAfter()` and `statusChanges().pageBefore()` methods.

```js
await client.events.statusChanges(<AN EVENT KEY>).firstPage(<OPTIONAL parameters>, <OPTIONAL pageSize>)
await client.events.statusChanges(<AN EVENT KEY>).pageAfter(<A STATUS CHANGE ID>, <OPTIONAL parameters>, <OPTIONAL pageSize>) 
await client.events.statusChanges(<AN EVENT KEY>).pageBefore(<A STATUS CHANGE ID>, <OPTIONAL parameters>, <OPTIONAL pageSize>) 
```  

You can also pass an optional parameter to _filter_, _sort_ or _order_ status changes. For this parameter, you can you use the helper class called `StatusChangesParams`.  

```js
const {StatusChangesParams} = require('seatsio')
let parameter = new StatusChangesParams().withFilter('testFilter')
let parameter = new StatusChangesParams().sortByObjectLabel()
let parameter = new StatusChangesParams().sortByDate()
let parameter = new StatusChangesParams().sortByStatus()
let parameter = new StatusChangesParams().sortDescending()
let parameter = new StatusChangesParams().sortAscending()
```
A combination of filter, sorting order and sorting option is also possible. 

```js
let parameter = new StatusChangesParams().withFilter('testFilter').sortByStatus().sortAscending()
```

### Retrieving object category and status (and other information)

```js
import { SeatsioClient, Region } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <WORKSPACE SECRET KEY>)
let objectInfos = await client.events.retrieveObjectInfos(event.key, ['A-1', 'A-2'])

console.log(objectInfos['A-1'].categoryKey)
console.log(objectInfos['A-1'].categoryLabel)
console.log(objectInfos['A-1'].status)
    
console.log(objectInfos['A-2'].categoryKey)
console.log(objectInfos['A-2'].categoryLabel)
console.log(objectInfos['A-2'].status)
```

### Event reports

Want to know which seats of an event are booked, and which ones are free? That’s where reporting comes in handy.

The report types you can choose from are:
- byStatus
- byCategoryLabel
- byCategoryKey
- byLabel
- byOrderId

[https://docs.seats.io/docs/api-event-reports](https://docs.seats.io/docs/api-event-reports)

```js
import { SeatsioClient, Region } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <WORKSPACE SECRET KEY>)
await client.eventReports.byStatus(<AN EVENT KEY>, <OPTIONAL FILTER>)
```

### Listing all charts

You can list all charts using `listAll()` method which returns an asynchronous iterator `AsyncIterator`. You can use `for await` loop to retrieve all charts.

```js
import { SeatsioClient, Region } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <WORKSPACE SECRET KEY>)

for await(let chart of client.charts.listAll()){
    console.log(`Chart key: ${chart.key}`)
}
```

### Listing charts page by page

E.g. to show charts in a paginated list on a dashboard.

Each page contains an `items` array of charts, and `nextPageStartsAfter` and `previousPageEndsBefore` properties. Those properties are the chart IDs after which the next page starts or the previous page ends.

```js
// ... user initially opens the screen ...

let firstPage = client.charts.listFirstPage();
firstPage.items.forEach(chart => console.log(`Chart key: ${chart.key}`));
```

```js
// ... user clicks on 'next page' button ...

let nextPage = client.charts.listPageAfter(firstPage.nextPageStartsAfter);
nextPage.items.forEach(chart => console.log(`Chart key: ${chart.key}`));
```

```js
// ... user clicks on 'previous page' button ...

let previousPage = client.charts.listPageBefore(nextPage.previousPageEndsBefore);
previousPage.items.forEach(chart => console.log(`Chart key: ${chart.key}`));
```

### Creating a workspace

```js
import { SeatsioClient, Region } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <COMPANY ADMIN KEY>)
await client.workspaces.create('a workspace');
```

### Creating a chart and an event with the company admin key

```js
import { SeatsioClient, Region } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <COMPANY ADMIN KEY>, <WORKSPACE PUBLIC KEY>)
let chart = await client.charts.create()
let event = await client.events.create(chart.key)
console.log(`Created a chart with key ${chart.key} and an event with key: ${event.key}`)
```

### Listing categories

```js
import { SeatsioClient, Region } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <COMPANY ADMIN KEY>, <WORKSPACE PUBLIC KEY>)
let categoryList = await client.charts.listCategories("the chart key")
for (const category of categoryList) {
    console.log(category.label)
}
```

### Updating a category

```js
import { SeatsioClient, Region } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <COMPANY ADMIN KEY>, <WORKSPACE PUBLIC KEY>)
await client.charts.updateCategory(chart.key, 1, new CategoryUpdateParams()
    .withLabel('New label').withColor('#bbbbbb').withAccessible(true))```
```

## Error Handling
When an API call results in an error, a rejected promise is returned with a value that looks like

```json
{
  "errors": [{ "code": "RATE_LIMIT_EXCEEDED", "message": "Rate limit exceeded" }],
  "messages": ["Rate limit exceeded"],
  "requestId": "123456",
  "status": 429
}
```

For a `POST` or `DELETE` request, the rejected value also has an `idempotencyKey` property (see [Idempotency](#idempotency)), and, when the server responded, a `status` property with the HTTP status of the response. If that value would otherwise be a string (for example, when the response has no body, or a proxy answered with an HTML error page), it is an `Error` with that string as its message instead.

## Idempotency

**NOTE**: Idempotency is currently in a soft launch: it is enabled per company and not yet publicly available. Contact Seats.io support to have it enabled for your company.

Every `POST` and `DELETE` request is sent with an `Idempotency-Key` header, a v4 UUID generated by the client. If idempotency is enabled for your company, the server executes a request with a given key only once, and replays the original response when it receives the same request with the same key again. The server keeps a key for 10 minutes.

If a request fails, the error contains the key in `idempotencyKey`. If you don't know whether the request was executed, you can send it again with the same key. That is the case when the connection was lost before the response arrived, or when the response is a server error (a `5xx` status, for example a `502` from a proxy while the server was still working on the request):

```js
const outcomeIsUnknown = e => (e.isAxiosError && !e.response) || e.status >= 500 || e.errors?.[0]?.code === 'IDEMPOTENCY_KEY_IN_USE'

try {
    await client.events.create(chartKey)
} catch (e) {
    if (!outcomeIsUnknown(e)) {
        throw e
    }
    await client.withIdempotencyKey(e.idempotencyKey).events.create(chartKey)
}
```

A `409` response with error code `IDEMPOTENCY_KEY_IN_USE` means the server is still working on an earlier request with the same key, so the outcome is still unknown: wait a few seconds and send the request again with the same key. Don't resend a request that got any other `4xx` response, such as a validation error: the server has already decided on it.

- Only do this if idempotency is enabled for your company. Otherwise the retry may execute the operation a second time.
- Retry within 5 minutes. After 10 minutes the server has forgotten the key, and a retry executes the operation again.
- Use a key for one operation only, and send the same request with it. A different request with the same key is rejected.
- Don't send two requests with the same key at the same time.

You can also supply your own key with `withIdempotencyKey(key)`. It must be a v4 UUID (`crypto.randomUUID()` gives you one), otherwise `withIdempotencyKey()` throws an error.

The client that `withIdempotencyKey()` returns has the workspace key, extra headers, maximum retries and request listener of the client it was made from, and a copy of the axios defaults of its `client.client` (such as `timeout`, `adapter`, `proxy`, `httpsAgent` and `headers`). Interceptors you added to `client.client` are not copied. It is always a plain `SeatsioClient`: if you call `withIdempotencyKey()` on a subclass of `SeatsioClient`, the fields and methods that the subclass adds are not there.

## Rate limiting - exponential backoff

This library supports [exponential backoff](https://en.wikipedia.org/wiki/Exponential_backoff).

When you send too many concurrent requests, the server returns an error `429 - Too Many Requests`. The client reacts to this by waiting for a while, and then retrying the request. The wait grows exponentially and is randomized (jitter) so that concurrent clients don't retry in lockstep. When the response has a `Retry-After` header in seconds, the client waits at least that long. When `Retry-After` asks for more than 30 seconds (a daily limit can ask for hours), the client doesn't retry and rejects with the `429` at once. In a browser, the client can only read `Retry-After` when the server lists it in `Access-Control-Expose-Headers`; otherwise it uses the backoff alone.
If the request still fails with an error `429`, it waits a little longer, and try again. By default this happens 5 times, before giving up (after 6 to 12 seconds of waiting, unless `Retry-After` asks for longer). A request never waits more than 60 seconds in total: when that is used up, or when `Retry-After` asks for longer than what is left of it, the client gives up even if retries are left.

To change the maximum number of retries, create the `SeatsioClient` as follows:

```js
import { SeatsioClient, Region } from 'seatsio'

let client = new SeatsioClient(Region.EU(), <WORKSPACE SECRET KEY>).setMaxRetries(3)
```

Passing in 0 disables exponential backoff completely. In that case, the client will never retry a failed request.

## TypeScript

Since v76, this package contains TypeScript definitions.
