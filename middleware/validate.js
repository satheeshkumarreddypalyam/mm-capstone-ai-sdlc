const { ApiError } = require('./errorHandler');

const CREATE_TASK_FIELDS = ['title'];

function validationError(message, field, reason) {
  return new ApiError(400, 'VALIDATION_ERROR', message, { field, reason });
}

// Returns the cleaned values to store, or throws a 400 ApiError.
function validateCreateTask(body) {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw validationError('Body must be a JSON object', 'body', 'must_be_object');
  }

  const unknown = Object.keys(body).find((key) => !CREATE_TASK_FIELDS.includes(key));
  if (unknown !== undefined) {
    throw validationError(`Unknown field: ${unknown}`, unknown, 'not_allowed');
  }

  if (body.title !== undefined && typeof body.title !== 'string') {
    throw validationError('title must be a string', 'title', 'must_be_string');
  }

  const title = body.title?.trim() ?? '';
  if (title === '') {
    throw validationError('title is required', 'title', 'required');
  }

  return { title };
}

// Returns the id as a number, or throws a 400 ApiError.
function validateTaskId(param) {
  const id = Number(param);
  if (!/^\d+$/.test(param) || !Number.isSafeInteger(id)) {
    throw validationError('id must be an integer', 'id', 'must_be_integer');
  }
  return id;
}

module.exports = { validateCreateTask, validateTaskId };
