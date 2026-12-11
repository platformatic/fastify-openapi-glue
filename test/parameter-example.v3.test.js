import { strict as assert } from 'node:assert/strict'
import { test } from 'node:test'
import Fastify from 'fastify'
import fastifyOpenapiGlue from '../index.js'

const testSpec = {
  openapi: '3.0.3',
  info: { title: 'Parameter examples', version: '1.0.0' },
  paths: {
    '/things/{id}': {
      get: {
        operationId: 'getThing',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'The thing',
            schema: { type: 'string' },
            example: 'thing-1',
          },
          {
            name: 'limit',
            in: 'query',
            description: 'How many',
            schema: { type: 'integer' },
            example: 10,
          },
          {
            name: 'kind',
            in: 'query',
            description: 'Of which kind',
            schema: { type: 'string' },
            examples: {
              first: { summary: 'The first', value: 'a' },
              second: { value: 'b' },
              elsewhere: { externalValue: 'https://example.com/c.json' },
            },
          },
          {
            name: 'filter',
            in: 'query',
            description: 'No example here',
            schema: { type: 'string' },
          },
        ],
        responses: { 200: { description: 'ok' } },
      },
    },
  },
}

const serviceHandlers = { getThing: async () => ({}) }

// Fastify's Ajv is strict, so a keyword it does not know, as `example` is not, fails the
// registration: the example has to arrive as the standard `examples`.
const routeSchemaOf = async (specification) => {
  const fastify = Fastify()
  let schema
  fastify.addHook('onRoute', (routeOptions) => {
    if (routeOptions.schema?.operationId === 'getThing') {
      schema = routeOptions.schema
    }
  })
  fastify.register(fastifyOpenapiGlue, { specification, serviceHandlers })
  await fastify.ready()
  return schema
}

test("a parameter's example is kept in its schema as examples", async () => {
  const schema = await routeSchemaOf(testSpec)
  assert.deepEqual(schema.params.properties.id, {
    type: 'string',
    description: 'The thing',
    examples: ['thing-1'],
  })
  assert.deepEqual(schema.querystring.properties.limit, {
    type: 'integer',
    description: 'How many',
    examples: [10],
  })
})

test("a parameter's examples are kept in its schema as the values of each", async () => {
  const schema = await routeSchemaOf(testSpec)
  assert.deepEqual(schema.querystring.properties.kind.examples, ['a', 'b'])
})

test('a parameter with no example has none added', async () => {
  const schema = await routeSchemaOf(testSpec)
  assert.equal('examples' in schema.querystring.properties.filter, false)
})

test("a schema's own examples win over the parameter's example", async () => {
  // OpenAPI 3.0 has no `examples` of a schema, OpenAPI 3.1 has.
  const specification = structuredClone(testSpec)
  specification.openapi = '3.1.0'
  specification.paths['/things/{id}'].get.parameters[0].schema.examples = ['own']
  const schema = await routeSchemaOf(specification)
  assert.deepEqual(schema.params.properties.id.examples, ['own'])
})

test('the specification is left as it was, and can be registered again', async () => {
  const before = structuredClone(testSpec)
  await routeSchemaOf(testSpec)
  const schema = await routeSchemaOf(testSpec)
  assert.deepEqual(testSpec, before)
  assert.deepEqual(schema.params.properties.id.examples, ['thing-1'])
})
