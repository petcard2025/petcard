function makeResponse() {
  const res = { statusCode: 200, body: undefined }
  res.status = jest.fn(code => { res.statusCode = code; return res })
  res.json = jest.fn(body => { res.body = body; return res })
  return res
}

module.exports = { makeResponse }
