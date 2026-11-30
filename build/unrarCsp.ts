import type { Plugin } from 'vite'

// node-unrar-js 2.0.2 ships with two Embind wrappers generated with the Function
// constructor. Keep the native UnRAR decoder and use ordinary closures in extension pages and workers.
const namedFunction = `
function createNamedFunction(name, body) {
  return Object.defineProperty(function (...args) {
    return body.apply(this, args);
  }, "name", { value: makeLegalFunctionName(name), configurable: true });
}
`

const methodInvoker = `
function craftInvokerFunction(humanName, argTypes, classType, invoker, target) {
  const isMethod = argTypes[1] !== null && classType !== null;
  const parameters = argTypes.slice(isMethod ? 1 : 2);
  const needsStack = parameters.some(type => type.destructorFunction === undefined);
  const count = argTypes.length - 2;
  const invoke = createNamedFunction(humanName, function (...args) {
    if (args.length !== count) throwBindingError(humanName + " expects " + count + " arguments");
    const stack = needsStack ? [] : null;
    const values = isMethod ? [this, ...args] : args;
    const wired = [];
    let result;
    try {
      for (const [index, value] of values.entries()) {
        wired.push(parameters[index].toWireType(stack, value));
      }
      result = invoker(target, ...wired);
    } finally {
      if (needsStack) runDestructors(stack);
      else wired.forEach((value, index) => parameters[index].destructorFunction?.(value));
    }
    if (argTypes[0].name !== "void") return argTypes[0].fromWireType(result);
  });
  return Object.defineProperty(invoke, "length", { value: count });
}
`

export function staticUnrarBindings(source: string): string {
  // Match declaration boundaries in the pinned generated module so that an
  // upstream layout change is caught during the build.
  let code = source
  for (const [name, nextName, replacement] of [
    ['createNamedFunction', 'extendError', namedFunction],
    ['craftInvokerFunction', '__embind_register_class_function', methodInvoker],
  ]) {
    const start = code.indexOf(`function ${name}(`)
    const end = code.indexOf(`function ${nextName}(`, start)
    if (start < 0 || end < 0) throw new Error(`Unsupported node-unrar-js bindings: ${name}`)
    code = code.slice(0, start) + replacement + code.slice(end)
  }
  return code
}

export function unrarCsp(): Plugin {
  return {
    name: 'websee-unrar-csp',
    enforce: 'pre',
    apply: 'build',
    transform(source, id) {
      if (id.endsWith('/node-unrar-js/esm/js/unrar.js')) return { code: staticUnrarBindings(source), map: null }
    },
  }
}
