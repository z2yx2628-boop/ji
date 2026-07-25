function ok(data = null, message = 'success') {
  return {
    code: 0,
    data,
    message,
  };
}

function fail(code, message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.businessCode = code;
  return error;
}

function sendFail(reply, code, message, statusCode = 400) {
  reply.code(statusCode);
  return {
    code,
    data: null,
    message,
  };
}

module.exports = {
  ok,
  fail,
  sendFail,
};
