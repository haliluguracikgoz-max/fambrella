package online.fambrella.alert

import java.lang.reflect.Proxy

/** Stands for the parts of an interface that a test does not expect to be used. */
internal inline fun <reified T : Any> nothing(): T = Proxy.newProxyInstance(T::class.java.classLoader, arrayOf(T::class.java)) { _, method, _ ->
    error("${T::class.java.simpleName}.${method.name} is not expected here")
} as T
