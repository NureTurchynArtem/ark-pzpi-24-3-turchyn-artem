#pragma once

namespace iot {

/**
 * Відкриті кореневі сертифікати центрів Google Trust Services і Let's Encrypt
 * у форматі PEM. Ними перевіряється сертифікат розгорнутого сервера.
 */
extern const char kRootCertificates[];

}  // namespace iot
