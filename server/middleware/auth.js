async function authenticate(request, reply) {
  try {
    await request.jwtVerify();
  } catch (error) {
    reply.code(401);
    return reply.send({
      code: -3,
      data: null,
      message: '未登录或登录已失效',
    });
  }
}

module.exports = {
  authenticate,
};
